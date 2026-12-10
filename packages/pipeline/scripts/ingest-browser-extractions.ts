import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  SourceRegistryEntrySchema,
  type ProgramFee,
  type ProgramOffering,
  type SourceRegistryEntry,
} from "@raahnuma/schema";
import { loadDegreeAliases, normalizeProgramName, resolveDegreeId } from "../src/aliases";
import { readGeneratedCatalog } from "../src/catalog-validation";
import { loadCurriculumAliases, resolveDisciplineId } from "../src/curriculum-identity";
import {
  resolveDatabasePath,
  syncCatalogToLocalDb,
  syncUniversityWebsiteRecordsToLocalDb,
} from "../src/db";
import { findDataDir } from "../src/ingest";
import { hashContent } from "../src/normalization";
import { stableId } from "../src/trust";
import {
  loadOrInitUniversityWebsiteRegistry,
  saveUniversityWebsiteRegistry,
} from "../src/university-scraper";

interface BrowserExtractedFile {
  version: number;
  extracted_at: string;
  extraction_method: string;
  universities: Array<{
    university_id: string;
    programs_url: string;
    programs: string[];
    fees_url: string;
    fees: Array<{
      label: string;
      amount: number;
      currency: string;
      frequency: ProgramFee["frequency"];
    }>;
  }>;
}

async function main(): Promise<void> {
  const dataDir = findDataDir(process.cwd());
  const filePath = join(dataDir, "browser-extracted-universities.json");
  const payload = JSON.parse(readFileSync(filePath, "utf8")) as BrowserExtractedFile;
  const verifiedAt = payload.extracted_at || new Date().toISOString();

  const catalog = readGeneratedCatalog(dataDir);
  const degreeAliases = loadDegreeAliases(join(dataDir, "degree-aliases.json"), new Set(catalog.degrees.map(d => d.id)));
  const curriculumAliases = loadCurriculumAliases(join(dataDir, "curriculum-aliases.json"));
  const uniById = new Map(catalog.universities.map(u => [u.id, u]));
  const offeringMap = new Map(catalog.programOfferings.map(o => [o.id, o]));
  const sourceMap = new Map(catalog.universitySources.sources.map(s => [s.id, s]));
  const registry = loadOrInitUniversityWebsiteRegistry(dataDir, catalog, new Date(verifiedAt));
  const recordByUni = new Map(registry.records.map(r => [r.university_id, r]));

  let addedOfferings = 0;
  let updatedOfferings = 0;

  for (const entry of payload.universities) {
    const uni = uniById.get(entry.university_id);
    if (!uni || !uni.website_url) {
      console.warn(`Skipping unknown university ${entry.university_id}`);
      continue;
    }

    const canonicalHost = new URL(uni.website_url).hostname.toLowerCase().replace(/^www\./, "");
    const snapHash = hashContent(JSON.stringify(entry));

    const progSource: SourceRegistryEntry = SourceRegistryEntrySchema.parse({
      id: `university-${uni.id}-programs-browser-${stableId("browser", entry.programs_url).slice(-8)}`,
      name: `${uni.name}: Official Undergraduate Programs`,
      url: entry.programs_url,
      source_type: "university_programs",
      university_id: uni.id,
      enabled: true,
      schedule: "yearly",
      content_type: "html",
      official: true,
      allowed_hosts: [canonicalHost],
      selectors: { content: "main, body" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "RaahnumaSourceBot/1.0", request_delay_ms: 1000 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: verifiedAt, content_hash: snapHash },
    });

    const feeSource: SourceRegistryEntry = SourceRegistryEntrySchema.parse({
      id: `university-${uni.id}-fees-browser-${stableId("browser", entry.fees_url).slice(-8)}`,
      name: `${uni.name}: Official Fee Structure`,
      url: entry.fees_url,
      source_type: "university_fees",
      university_id: uni.id,
      enabled: true,
      schedule: "yearly",
      content_type: "html",
      official: true,
      allowed_hosts: [canonicalHost],
      selectors: { content: "main, body" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "RaahnumaSourceBot/1.0", request_delay_ms: 1000 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: verifiedAt, content_hash: snapHash },
    });

    sourceMap.set(progSource.id, progSource);
    sourceMap.set(feeSource.id, feeSource);

    const fees: ProgramFee[] = entry.fees.map(f => ({
      label: f.label,
      amount: f.amount,
      currency: f.currency,
      frequency: f.frequency,
      source_url: entry.fees_url,
      last_verified: verifiedAt,
    }));

    for (const rawName of entry.programs) {
      const degreeId = resolveDegreeId(rawName, degreeAliases);
      const disciplineId = resolveDisciplineId(rawName, curriculumAliases, catalog.curriculumDisciplines);
      if (!degreeId && !disciplineId) continue;

      const normalized = normalizeProgramName(rawName);
      const id = stableId("program", uni.id, degreeId ?? disciplineId!, normalized);
      const existing = offeringMap.get(id);

      const offering: ProgramOffering = {
        ...(existing ?? {}),
        id,
        university_id: uni.id,
        campus_id: existing?.campus_id ?? null,
        degree_id: degreeId,
        discipline_id: disciplineId,
        raw_program_name: rawName,
        shift: existing?.shift ?? null,
        admissions_status: existing?.admissions_status ?? "unknown",
        recognition_status: existing?.recognition_status ?? "unknown",
        recognition_note: existing?.recognition_note ?? "HEC university recognition is separate from program-level accreditation.",
        accreditation: existing?.accreditation ?? null,
        official_program_url: entry.programs_url,
        credit_hours: existing?.credit_hours ?? null,
        duration_years: existing?.duration_years ?? null,
        fees,
        last_seen_on_official_site: verifiedAt,
        trust: {
          source_url: entry.programs_url,
          source_title: `${uni.name}: ${rawName}`,
          last_verified: verifiedAt,
          retrieved_on: verifiedAt,
          verified_by: "official-source-pipeline",
          status: "VERIFIED",
          confidence: "high",
          notes: "Extracted from official university website via Chrome browser verification.",
          snapshot_ref: snapHash,
        },
      };

      if (existing) updatedOfferings += 1;
      else addedOfferings += 1;
      offeringMap.set(id, offering);
    }

    // Update persistent website registry record
    const rec = recordByUni.get(uni.id);
    if (rec) {
      if (!rec.discovered_urls.programs.includes(entry.programs_url)) {
        rec.discovered_urls.programs = [...rec.discovered_urls.programs, entry.programs_url].sort();
      }
      if (!rec.discovered_urls.fees.includes(entry.fees_url)) {
        rec.discovered_urls.fees = [...rec.discovered_urls.fees, entry.fees_url].sort();
      }
      rec.scrape_status = "scraped";
      rec.last_scraped_at = verifiedAt;
      rec.next_refresh_at = new Date(Date.parse(verifiedAt) + 365 * 24 * 60 * 60 * 1000).toISOString();
      rec.error = null;
    }
  }

  catalog.programOfferings = [...offeringMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  catalog.universitySources = {
    ...catalog.universitySources,
    updated_at: verifiedAt,
    sources: [...sourceMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };

  const genDir = join(dataDir, "generated");
  writeFileSync(join(genDir, "program-offerings.json"), `${JSON.stringify(catalog.programOfferings, null, 2)}\n`);
  writeFileSync(join(genDir, "university-sources.json"), `${JSON.stringify(catalog.universitySources, null, 2)}\n`);

  const updatedRegistry = loadOrInitUniversityWebsiteRegistry(dataDir, catalog, new Date(verifiedAt));
  saveUniversityWebsiteRegistry(dataDir, updatedRegistry);

  const dbPath = resolveDatabasePath(join(dataDir, "raahnuma.db"));
  const stats = syncCatalogToLocalDb(catalog, dbPath);
  syncUniversityWebsiteRecordsToLocalDb(updatedRegistry.records, dbPath);

  console.log(`✓ Browser ingestion complete: +${addedOfferings} new offerings, ${updatedOfferings} updated.`);
  console.log(`✓ Total catalog: ${stats.universities} universities, ${stats.disciplines} disciplines, ${stats.offerings} offerings, ${stats.deadlines} deadlines.`);
}

main().catch(err => {
  console.error("Browser ingestion failed:", err);
  process.exitCode = 1;
});
