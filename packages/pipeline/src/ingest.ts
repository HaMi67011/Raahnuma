import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  CurriculumDisciplineSchema,
  DeadlineSchema,
  MeritRecordSchema,
  ProgramOfferingSchema,
  type SourceRegistryEntry,
  UnmappedProgramSchema,
  UniversitySchema,
} from "@raahnuma/schema";
import { seedDegrees, seedUniversities } from "@raahnuma/content";
import { loadDegreeAliases, normalizeProgramName, resolveDegreeId, stripDegreePrefix } from "./aliases";
import { adaptHecCurricula } from "./adapters/hec-curricula";
import { adaptHecUniversities, adaptHecUniversityProfile } from "./adapters/hec-universities";
import { adaptUniversityAdmissions } from "./adapters/university-admissions";
import { GENERATED_FILES, readGeneratedCatalog, validateGeneratedCatalog } from "./catalog-validation";
import { checkSource, checkSources, loadEffectiveSourceRegistry, loadSourceRegistry, sourceIsDue } from "./source-check";
import { assertOfficialUrl } from "./robots";
import { canonicalizeCurriculumDisciplines, loadCurriculumAliases, resolveDisciplineId, type CurriculumAliasConfig } from "./curriculum-identity";
import { enrichCurriculumDetails } from "./curriculum-documents";
import { extractExamPattern } from "./academic-pattern";
import { discoverAcademicSources, discoverAdmissionsSources, discoverCourseDetailSources, discoverFeeSources, discoverProgramSources, syncUniversitySources } from "./university-sources";
import { applyUniversityProgramDetails, extractProgramFees, extractUniversityProgramDetails } from "./university-program-details";
import { syncCatalogToLocalDb } from "./db";
import { officialTrust, stableId } from "./trust";
import type { AdapterContext, AdapterResult, Fetcher, IngestionReport, PublishedCatalog, SourceCheckResult } from "./types";
import { emptyAdapterResult } from "./types";

const MAX_SOURCE_RUNS = 2000;

export interface IngestionOptions {
  dataDir?: string;
  registryPath?: string;
  aliasPath?: string;
  curriculumAliasPath?: string;
  fetcher?: Fetcher;
  now?: () => Date;
  force?: boolean;
}

interface ParseableSchema {
  safeParse: (value: unknown) => { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } };
}

export function findDataDir(startDir: string): string {
  let current = resolve(startDir);
  while (true) {
    if (existsSync(join(current, "data", "source-registry.json"))) return join(current, "data");
    if (existsSync(join(current, "source-registry.json"))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error("Could not locate data/source-registry.json");
    current = parent;
  }
}

function sameOfficialUrl(left: string | null, right: string): boolean {
  if (!left) return false;
  try {
    const leftUrl = new URL(left);
    const rightUrl = new URL(right);
    leftUrl.hash = "";
    rightUrl.hash = "";
    return leftUrl.toString() === rightUrl.toString();
  } catch {
    return false;
  }
}

function admissionsSourcePriority(source: SourceRegistryEntry): number {
  const label = `${source.id} ${source.name} ${source.url}`.toLowerCase();
  let score = source.patterns.admissions_parent ? 8 : 0;
  if (/\b(?:schedule|important dates|dates to remember|spring|fall)\b/.test(label)) score += 4;
  if (new URL(source.url).pathname !== "/") score += 1;
  if (source.schedule === "daily") score += 1;
  return score;
}

function selectAdmissionsSource(sources: readonly SourceRegistryEntry[], universityId: string): SourceRegistryEntry | null {
  return sources
    .filter(source => source.university_id === universityId && source.source_type === "university_admissions" && source.official && source.enabled)
    .sort((left, right) => admissionsSourcePriority(right) - admissionsSourcePriority(left)
      || (right.fetch_state.last_checked_at ?? "").localeCompare(left.fetch_state.last_checked_at ?? "")
      || left.url.localeCompare(right.url))[0] ?? null;
}

function recordKey(record: object): string {
  const value = record as Record<string, unknown>;
  if (typeof value.id === "string") return value.id;
  if (typeof value.program_id === "string" && typeof value.type === "string") {
    return `${value.program_id}|${String(value.cycle_label ?? "")}|${value.type}|${String(value.date ?? "")}`;
  }
  if (typeof value.program_id === "string" && typeof value.closing_aggregate === "number") {
    return `${value.program_id}|${String(value.cycle_label ?? "")}|${String(value.list_round ?? "")}|${String(value.seat_type ?? "")}`;
  }
  return JSON.stringify(value);
}

function mergeRecords<T extends object>(existing: T[], incoming: T[]): T[] {
  const merged = new Map<string, T>();
  for (const record of [...existing, ...incoming]) {
    const key = recordKey(record);
    const previous = merged.get(key);
    if (!previous) {
      merged.set(key, record);
      continue;
    }

    const next = { ...record } as Record<string, unknown>;
    const old = previous as Record<string, unknown>;
    
    // Find the best exam-provenance source among all incoming records with the same key
    // We'll collect all incoming records (including the current one) that have full exam provenance
    // First, check if the current record has full exam provenance
    const hasCurrentExamProvenance = (
      next.exam_pattern_source_url !== null &&
      next.exam_pattern_last_verified !== null &&
      (next.academic_system !== null || (Array.isArray(next.exam_components) && next.exam_components.length > 0))
    );
    
    for (const [field, value] of Object.entries(next)) {
      if (field === "trust") continue;
      if (value === null && old[field] !== null && old[field] !== undefined) next[field] = old[field];
      if (field === "fees" && Array.isArray(value) && Array.isArray(old[field])) {
        const incomingFees = value as Array<{ source_url?: unknown }>; 
        const existingFees = old[field] as Array<{ source_url?: unknown }>; 
        next[field] = [
          ...existingFees.filter(existing => !incomingFees.some(incoming => incoming.source_url === existing.source_url)),
          ...value,
        ];
      }
      if (Array.isArray(value) && value.length === 0 && Array.isArray(old[field]) && old[field].length > 0) next[field] = old[field];
      if (value === undefined && old[field] !== undefined) next[field] = old[field];
      if ((field === "admissions_status" || field === "recognition_status") && value === "unknown" && old[field] !== "unknown") {
        next[field] = old[field];
      }
    }
    
    // Enforce exam provenance atomicity: if current record has full provenance, use its values
    // Otherwise, preserve existing exam fields only if no incoming record has full provenance
    if (hasCurrentExamProvenance) {
      // Use current record's exam fields — they're already set in `next`
      // No action needed
    } else {
      // Preserve existing exam fields only if no incoming record has full provenance
      // Since we don't have access to other incoming records here, fall back to preserving old exam fields
      if (old.exam_pattern_source_url !== null && old.exam_pattern_last_verified !== null) {
        next.exam_pattern_source_url = old.exam_pattern_source_url;
        next.exam_pattern_last_verified = old.exam_pattern_last_verified;
        next.academic_system = old.academic_system ?? next.academic_system;
        next.exam_components = old.exam_components ?? next.exam_components;
      }
    }
    
    merged.set(key, next as T);
  }
  return [...merged.values()];
}

interface MappedOffering {
  program: PublishedCatalog["programOfferings"][number];
  degreeId: string | null;
  disciplineId: string | null;
  computedId: string;
  normalizedName: string;
  strippedName: string;
}

function migrateProgramMappings(
  catalog: PublishedCatalog,
  aliases: ReadonlyMap<string, string>,
  curriculumAliases: CurriculumAliasConfig
): PublishedCatalog {
  const programIds = new Map<string, string | null>();
  const removedAsUnmapped: PublishedCatalog["unmappedPrograms"] = [];
  const mapped: MappedOffering[] = [];

  for (const program of catalog.programOfferings) {
    const degreeId = resolveDegreeId(program.raw_program_name, aliases);
    const disciplineId = resolveDisciplineId(program.raw_program_name, curriculumAliases, catalog.curriculumDisciplines);
    const normalizedName = normalizeProgramName(program.raw_program_name);
    if (!degreeId && !disciplineId) {
      programIds.set(program.id, null);
      removedAsUnmapped.push({
        id: stableId("unmapped", program.university_id, normalizedName),
        raw_name: program.raw_program_name,
        university_id: program.university_id,
        campus_id: program.campus_id,
        suggested_degree_id: null,
        status: "pending",
        reviewed_by: null,
        trust: {
          ...program.trust,
          verified_by: null,
          status: "NEEDS_REVIEW",
          confidence: "low",
          notes: "A previously published offering no longer has an unambiguous degree or HEC discipline mapping. It is excluded from public factual claims and retained for review.",
        },
      });
      continue;
    }
    mapped.push({
      program,
      degreeId,
      disciplineId,
      computedId: stableId("program", program.university_id, degreeId ?? disciplineId!, normalizedName),
      normalizedName,
      strippedName: stripDegreePrefix(normalizedName) ?? normalizedName,
    });
  }

  const equivalentGroups = new Map<string, MappedOffering[]>();
  for (const offering of mapped) {
    const key = [
      offering.program.university_id,
      offering.program.campus_id ?? "",
      offering.degreeId ?? offering.disciplineId!,
      offering.strippedName,
    ].join("|");
    const group = equivalentGroups.get(key) ?? [];
    group.push(offering);
    equivalentGroups.set(key, group);
  }

  const mergedOfferings = [...equivalentGroups.values()].flatMap(group => {
    const preferred = group.find(offering => offering.normalizedName === offering.strippedName)
      ?? group.reduce((best, offering) => offering.program.raw_program_name.length < best.program.raw_program_name.length ? offering : best);
    const survivorId = preferred.computedId;
    const records = group.map(offering => {
      programIds.set(offering.program.id, survivorId);
      if (survivorId === offering.program.id
        && offering.degreeId === offering.program.degree_id
        && offering.disciplineId === (offering.program.discipline_id ?? null)
        && offering.program.raw_program_name === preferred.program.raw_program_name) return offering.program;
      return {
        ...offering.program,
        id: survivorId,
        raw_program_name: preferred.program.raw_program_name,
        degree_id: offering.degreeId,
        discipline_id: offering.disciplineId,
      };
    });
    return mergeRecords<PublishedCatalog["programOfferings"][number]>([], records).map(program => {
      const degreeId = resolveDegreeId(program.raw_program_name, aliases);
      const disciplineId = resolveDisciplineId(program.raw_program_name, curriculumAliases, catalog.curriculumDisciplines);
      return { ...program, degree_id: degreeId, discipline_id: disciplineId };
    });
  });
  const validProgramIds = new Set(mergedOfferings.map(program => program.id));
  const deadlines = catalog.deadlines.flatMap(deadline => {
    const mappedId = programIds.get(deadline.program_id);
    if (mappedId === null) return [];
    const programId = mappedId ?? deadline.program_id;
    if (!validProgramIds.has(programId)) return [];
    if (programId === deadline.program_id) return [deadline];
    return [{
      ...deadline,
      id: stableId("deadline", programId, deadline.cycle_label ?? "", deadline.type, deadline.date),
      program_id: programId,
    }];
  });
  const meritRecords = catalog.meritRecords.flatMap(record => {
    const mappedId = programIds.get(record.program_id);
    if (mappedId === null) return [];
    const programId = mappedId ?? record.program_id;
    if (!validProgramIds.has(programId)) return [];
    if (programId === record.program_id) return [record];
    return [{
      ...record,
      id: stableId("merit", programId, record.cycle_label, record.list_round, record.seat_type),
      program_id: programId,
    }];
  });
  return {
    ...catalog,
    programOfferings: mergedOfferings,
    deadlines: mergeRecords([], deadlines),
    meritRecords: mergeRecords([], meritRecords),
    unmappedPrograms: mergeRecords(catalog.unmappedPrograms, removedAsUnmapped),
  };
}

function reconcileUnmappedPrograms(catalog: PublishedCatalog): PublishedCatalog {
  const mapped = new Set(catalog.programOfferings.map(program => (
    `${program.university_id}|${normalizeProgramName(program.raw_program_name)}`
  )));
  return {
    ...catalog,
    unmappedPrograms: catalog.unmappedPrograms.filter(program => (
      !mapped.has(`${program.university_id}|${normalizeProgramName(program.raw_name)}`)
    )),
  };
}

function acceptRecord<T>(label: string, value: unknown, schema: ParseableSchema, warnings: string[]): T | null {
  const result = schema.safeParse(value);
  if (result.success) return value as T;
  warnings.push(`Rejected invalid ${label}: ${result.error?.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ") ?? "schema validation failed"}`);
  return null;
}

function dispatchAdapter(context: AdapterContext): AdapterResult {
  switch (context.source.source_type) {
    case "hec_universities":
      return adaptHecUniversities(context);
    case "hec_curricula":
      return adaptHecCurricula(context);
    case "university_admissions":
      return adaptUniversityAdmissions(context);
    case "university_academics":
      return { ...emptyAdapterResult(), warnings: ["Academic-policy sources are processed by the staged exam-pattern extractor"] };
    case "university_programs":
      return { ...emptyAdapterResult(), warnings: ["Program-detail sources are processed by the staged university-detail extractor"] };
    case "university_fees":
      return { ...emptyAdapterResult(), warnings: ["Fee sources are processed by the staged fee extractor"] };
    default:
      throw new Error(`Unknown registry source type: ${String(context.source.source_type)}`);
  }
}

function writeJsonIfChanged(filePath: string, value: unknown): boolean {
  const content = `${JSON.stringify(value, null, 2)}\n`;
  if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) return false;
  mkdirSync(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(temporaryPath, content, "utf8");
  renameSync(temporaryPath, filePath);
  return true;
}

interface StagedIngestionOptions {
  fetcher?: Fetcher;
  now: () => Date;
  force: boolean;
  dataDir: string;
  aliases: ReadonlyMap<string, string>;
  curriculumAliases: CurriculumAliasConfig;
}

function updateGeneratedFetchState(source: SourceRegistryEntry, checked: SourceCheckResult): void {
  source.fetch_state = {
    etag: checked.etag ?? source.fetch_state.etag,
    last_modified: checked.lastModified ?? source.fetch_state.last_modified,
    last_checked_at: checked.run.finished_at,
    content_hash: checked.contentHash ?? source.fetch_state.content_hash,
  };
}

async function processUniversitySources(catalog: PublishedCatalog, options: StagedIngestionOptions): Promise<SourceCheckResult["run"][]> {
  const runs: SourceCheckResult["run"][] = [];
  const discoveries: SourceRegistryEntry[] = [];
  const verifiedProfileUrls = new Set(catalog.sourceRuns
    .filter(run => run.status === "success" || run.status === "unchanged")
    .map(run => run.source_url));
  catalog.universities = catalog.universities.map(university => (
    university.website_url && university.website_source_url && !verifiedProfileUrls.has(university.website_source_url)
      ? { ...university, website_url: null }
      : university
  ));
  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, [], options.now());

  for (const source of catalog.universitySources.sources.filter(item => item.source_type === "hec_university_profiles")) {
    if (!sourceIsDue(source, options.now(), options.force)) continue;
    const checked = await checkSource(source, { fetcher: options.fetcher, now: options.now, force: options.force, dataDir: options.dataDir });
    runs.push(checked.run);
    updateGeneratedFetchState(source, checked);
    if ((checked.run.status === "success" || checked.run.status === "unchanged") && checked.html) {
      const profile = adaptHecUniversityProfile({
        source,
        html: checked.html,
        text: checked.text,
        retrievedAt: checked.run.finished_at,
        contentHash: checked.contentHash ?? "",
        aliases: options.aliases,
        curriculumAliases: options.curriculumAliases,
        curriculumDisciplines: catalog.curriculumDisciplines,
      });
      checked.run.warnings.push(...profile.warnings);
      catalog.universities = catalog.universities.map(university => university.hec_profile_url === source.url ? {
        ...university,
        website_url: profile.websiteUrl,
        website_source_url: source.url,
        recognition_notes: profile.recognitionNotes ?? university.recognition_notes,
      } : university);
      checked.run.record_counts = { universities_updated: 1 };
    }
  }

  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, discoveries, options.now());
  const admissionsSources = catalog.universitySources.sources.filter(item => item.source_type === "university_admissions");
  const knownAdmissionsSourceIds = new Set(admissionsSources.map(source => source.id));
  for (let index = 0; index < admissionsSources.length; index += 1) {
    const source = admissionsSources[index];
    if (!sourceIsDue(source, options.now(), options.force)) continue;
    const checked = await checkSource(source, { fetcher: options.fetcher, now: options.now, force: options.force, dataDir: options.dataDir });
    runs.push(checked.run);
    updateGeneratedFetchState(source, checked);
    if (checked.run.status !== "success" || !checked.contentHash) continue;
    const university = catalog.universities.find(item => item.id === source.university_id);
    if (!university) continue;
    const adapter = dispatchAdapter({
      source,
      html: checked.html,
      text: checked.text,
      retrievedAt: checked.run.finished_at,
      contentHash: checked.contentHash,
      aliases: options.aliases,
      curriculumAliases: options.curriculumAliases,
      curriculumDisciplines: catalog.curriculumDisciplines,
      existingPrograms: catalog.programOfferings,
    });
    const acceptedPrograms = adapter.programOfferings.flatMap(value => {
      const record = acceptRecord<PublishedCatalog["programOfferings"][number]>("program offering", value, ProgramOfferingSchema, checked.run.warnings);
      return record ? [record] : [];
    });
    const acceptedDeadlines = adapter.deadlines.flatMap(value => {
      const record = acceptRecord<PublishedCatalog["deadlines"][number]>("deadline", value, DeadlineSchema, checked.run.warnings);
      return record ? [record] : [];
    });
    const acceptedMerits = adapter.meritRecords.flatMap(value => {
      const record = acceptRecord<PublishedCatalog["meritRecords"][number]>("merit record", value, MeritRecordSchema, checked.run.warnings);
      return record ? [record] : [];
    });
    const acceptedUnmapped = adapter.unmappedPrograms.flatMap(value => {
      const record = acceptRecord<PublishedCatalog["unmappedPrograms"][number]>("unmapped program", value, UnmappedProgramSchema, checked.run.warnings);
      return record ? [record] : [];
    });
    checked.run.warnings.push(...adapter.warnings);
    catalog.programOfferings = mergeRecords(catalog.programOfferings, acceptedPrograms);
    catalog.deadlines = mergeRecords(catalog.deadlines, acceptedDeadlines);
    catalog.meritRecords = mergeRecords(catalog.meritRecords, acceptedMerits);
    catalog.unmappedPrograms = mergeRecords(catalog.unmappedPrograms, acceptedUnmapped);
    checked.run.record_counts = {
      program_offerings: acceptedPrograms.length,
      deadlines: acceptedDeadlines.length,
      merit_records: acceptedMerits.length,
      unmapped_programs: acceptedUnmapped.length,
    };
    const admissionsDiscoveries = discoverAdmissionsSources(checked, source, university);
    discoveries.push(
      ...admissionsDiscoveries,
      ...discoverAcademicSources(checked, source, university),
      ...discoverFeeSources(checked, source, university),
      ...discoverProgramSources(checked, source, university, acceptedPrograms)
    );
    for (const admissionSource of admissionsDiscoveries) {
      if (knownAdmissionsSourceIds.has(admissionSource.id)) continue;
      knownAdmissionsSourceIds.add(admissionSource.id);
      admissionsSources.push(admissionSource);
    }
  }

  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, discoveries, options.now());
  const programSources = catalog.universitySources.sources.filter(item => item.source_type === "university_programs");
  const knownProgramSourceIds = new Set(programSources.map(source => source.id));
  for (let index = 0; index < programSources.length; index += 1) {
    const source = programSources[index];
    if (!sourceIsDue(source, options.now(), options.force)) continue;
    const checked = await checkSource(source, { fetcher: options.fetcher, now: options.now, force: options.force, dataDir: options.dataDir });
    runs.push(checked.run);
    updateGeneratedFetchState(source, checked);
    if (checked.run.status !== "success" || !checked.contentHash) continue;
    const contentHash = checked.contentHash;
    const university = catalog.universities.find(item => item.id === source.university_id);
    if (!university) continue;
    const programUrl = source.patterns.program_url ?? source.url;
    let updated = 0;
    catalog.programOfferings = catalog.programOfferings.map(offering => {
      if (offering.university_id !== source.university_id || !sameOfficialUrl(offering.official_program_url, programUrl)) return offering;
      const details = extractUniversityProgramDetails({
        text: checked.text,
        html: checked.html,
        sourceUrl: source.url,
        verifiedAt: checked.run.finished_at,
      });
      const next = applyUniversityProgramDetails(offering, details, {
        sourceUrl: source.url,
        verifiedAt: checked.run.finished_at,
        trust: officialTrust(source, checked.run.finished_at, contentHash, "University-published program details."),
      });
      if (next !== offering) updated += 1;
      return next;
    });
    checked.run.record_counts = { programs_updated: updated };
    if (updated === 0) checked.run.warnings.push("No mapped offering matched this official program page");
    discoveries.push(
      ...discoverAcademicSources(checked, source, university),
      ...discoverFeeSources(checked, source, university)
    );
    if (!source.patterns.program_url) {
      const courseSources = discoverCourseDetailSources(checked, source, university);
      for (const courseSource of courseSources) {
        if (knownProgramSourceIds.has(courseSource.id)) continue;
        knownProgramSourceIds.add(courseSource.id);
        discoveries.push(courseSource);
        programSources.push(courseSource);
      }
    }
  }

  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, discoveries, options.now());
  for (const source of catalog.universitySources.sources.filter(item => item.source_type === "university_fees")) {
    if (!sourceIsDue(source, options.now(), options.force)) continue;
    const checked = await checkSource(source, { fetcher: options.fetcher, now: options.now, force: options.force, dataDir: options.dataDir });
    runs.push(checked.run);
    updateGeneratedFetchState(source, checked);
    if (checked.run.status !== "success" || !checked.contentHash) continue;
    let updated = 0;
    catalog.programOfferings = catalog.programOfferings.map(offering => {
      if (offering.university_id !== source.university_id) return offering;
      const fees = extractProgramFees({
        text: checked.text,
        html: checked.html,
        sourceUrl: source.url,
        verifiedAt: checked.run.finished_at,
        programName: offering.raw_program_name,
      });
      if (fees.length === 0) return offering;
      updated += 1;
      return applyUniversityProgramDetails(offering, {
        duration_years: null,
        semester_count: null,
        course_count: null,
        credit_hours: null,
        academic_system: null,
        exam_components: [],
        courses: [],
        fees,
      }, { sourceUrl: source.url, verifiedAt: checked.run.finished_at });
    });
    checked.run.record_counts = { programs_updated: updated };
    if (updated === 0) checked.run.warnings.push("No fee amounts could be tied unambiguously to a mapped program");
  }

  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, discoveries, options.now());
  for (const source of catalog.universitySources.sources.filter(item => item.source_type === "university_academics")) {
    if (!sourceIsDue(source, options.now(), options.force)) continue;
    const checked = await checkSource(source, { fetcher: options.fetcher, now: options.now, force: options.force, dataDir: options.dataDir });
    runs.push(checked.run);
    updateGeneratedFetchState(source, checked);
    if (checked.run.status !== "success") continue;
    const pattern = extractExamPattern(checked.text);
    if (pattern.academic_system === "unknown" && pattern.exam_components.length === 0) {
      checked.run.warnings.push("No explicit academic system or assessment components were stated");
      continue;
    }
    let updated = 0;
    catalog.programOfferings = catalog.programOfferings.map(offering => {
      if (offering.university_id !== source.university_id) return offering;
      updated += 1;
      return {
        ...offering,
        academic_system: pattern.academic_system === "unknown" ? offering.academic_system : pattern.academic_system,
        exam_components: pattern.exam_components.length > 0
          ? [...new Set([...(offering.exam_components ?? []), ...pattern.exam_components])]
          : offering.exam_components,
        exam_pattern_source_url: source.url,
        exam_pattern_last_verified: checked.run.finished_at,
      };
    });
    checked.run.record_counts = { programs_updated: updated };
  }
  catalog.universitySources = syncUniversitySources(catalog.universities, catalog.universitySources, discoveries, options.now());
  return runs;
}

export async function runIngestion(options: IngestionOptions = {}): Promise<IngestionReport> {
  const now = options.now ?? (() => new Date());
  const dataDir = options.dataDir ?? findDataDir(process.cwd());
  const registryPath = options.registryPath ?? join(dataDir, "source-registry.json");
  const aliasPath = options.aliasPath ?? join(dataDir, "degree-aliases.json");
  const curriculumAliasPath = options.curriculumAliasPath ?? join(dataDir, "curriculum-aliases.json");
  const curriculumAliases = loadCurriculumAliases(curriculumAliasPath);
  const registry = loadSourceRegistry(registryPath);
  const previous = readGeneratedCatalog(dataDir);
  const degrees = mergeRecords(seedDegrees, previous.degrees);
  const aliases = loadDegreeAliases(aliasPath, new Set(degrees.map(degree => degree.id)));
  const summary = await checkSources(registry, { fetcher: options.fetcher, now, force: options.force, dataDir });
  const checkedResults = new Map(summary.results.map(result => [result.run.source_id, result]));

  let catalog: PublishedCatalog = {
    universities: mergeRecords(seedUniversities, previous.universities),
    curriculumDisciplines: canonicalizeCurriculumDisciplines(mergeRecords([], previous.curriculumDisciplines), curriculumAliases),
    curriculumDetails: mergeRecords([], previous.curriculumDetails),
    degrees,
    programOfferings: mergeRecords([], previous.programOfferings),
    deadlines: mergeRecords([], previous.deadlines),
    meritRecords: mergeRecords([], previous.meritRecords),
    sourceRuns: mergeRecords([], [...previous.sourceRuns, ...summary.runs]),
    unmappedPrograms: mergeRecords([], previous.unmappedPrograms),
    universitySources: previous.universitySources,
  };
  catalog = migrateProgramMappings(catalog, aliases, curriculumAliases);

  for (const source of registry.sources) {
    const checked = checkedResults.get(source.id);
    const run = summary.runs.find(item => item.source_id === source.id);
    if (!run) continue;
    if (!checked || (run.status !== "success" && run.status !== "unchanged")) {
      continue;
    }

    try {
      if (run.status === "unchanged") {
        source.fetch_state.etag = checked.etag ?? source.fetch_state.etag;
        source.fetch_state.last_modified = checked.lastModified ?? source.fetch_state.last_modified;
        source.fetch_state.last_checked_at = run.finished_at;
        continue;
      }
      if (!checked.contentHash) throw new Error("Changed source has no content hash");
      const adapter = dispatchAdapter({
        source,
        html: checked.html,
        text: checked.text,
        retrievedAt: run.finished_at,
        contentHash: checked.contentHash,
        aliases,
        curriculumAliases,
        curriculumDisciplines: catalog.curriculumDisciplines,
        existingPrograms: catalog.programOfferings,
      });
      if ((source.source_type === "hec_universities" && adapter.universities.length === 0)
        || (source.source_type === "hec_curricula" && adapter.curriculumDisciplines.length === 0)) {
        throw new Error("Official catalog extraction produced no records; previous published values were preserved");
      }

      run.warnings.push(...adapter.warnings);
      const accepted = {
        universities: adapter.universities.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["universities"][number]>("university", value, UniversitySchema, run.warnings);
          return record ? [record] : [];
        }),
        curriculumDisciplines: adapter.curriculumDisciplines.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["curriculumDisciplines"][number]>("curriculum discipline", value, CurriculumDisciplineSchema, run.warnings);
          return record ? [record] : [];
        }),
        programOfferings: adapter.programOfferings.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["programOfferings"][number]>("program offering", value, ProgramOfferingSchema, run.warnings);
          return record ? [record] : [];
        }),
        deadlines: adapter.deadlines.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["deadlines"][number]>("deadline", value, DeadlineSchema, run.warnings);
          return record ? [record] : [];
        }),
        meritRecords: adapter.meritRecords.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["meritRecords"][number]>("merit record", value, MeritRecordSchema, run.warnings);
          return record ? [record] : [];
        }),
        unmappedPrograms: adapter.unmappedPrograms.flatMap(value => {
          const record = acceptRecord<PublishedCatalog["unmappedPrograms"][number]>("unmapped program", value, UnmappedProgramSchema, run.warnings);
          return record ? [record] : [];
        }),
      };
      if ((source.source_type === "hec_universities" && accepted.universities.length === 0)
        || (source.source_type === "hec_curricula" && accepted.curriculumDisciplines.length === 0)) {
        throw new Error("Official catalog records failed validation; previous published values were preserved");
      }
      catalog.universities = source.source_type === "hec_universities"
        ? mergeRecords([...seedUniversities, ...previous.universities.filter(record => record.trust.source_url !== source.url)], accepted.universities)
        : mergeRecords(catalog.universities, accepted.universities);
      catalog.curriculumDisciplines = canonicalizeCurriculumDisciplines(source.source_type === "hec_curricula"
        ? mergeRecords(previous.curriculumDisciplines.filter(record => record.trust.source_url !== source.url), accepted.curriculumDisciplines)
        : mergeRecords(catalog.curriculumDisciplines, accepted.curriculumDisciplines), curriculumAliases);
      catalog.programOfferings = mergeRecords(catalog.programOfferings, accepted.programOfferings);
      catalog.deadlines = mergeRecords(catalog.deadlines, accepted.deadlines);
      catalog.meritRecords = mergeRecords(catalog.meritRecords, accepted.meritRecords);
      catalog.unmappedPrograms = mergeRecords(catalog.unmappedPrograms, accepted.unmappedPrograms);
      run.record_counts = {
        universities: accepted.universities.length,
        curriculum_disciplines: accepted.curriculumDisciplines.length,
        program_offerings: accepted.programOfferings.length,
        deadlines: accepted.deadlines.length,
        merit_records: accepted.meritRecords.length,
        unmapped_programs: accepted.unmappedPrograms.length,
      };
      source.fetch_state = {
        etag: checked.etag ?? source.fetch_state.etag,
        last_modified: checked.lastModified ?? source.fetch_state.last_modified,
        last_checked_at: run.finished_at,
        content_hash: checked.contentHash,
      };
    } catch (error) {
      run.status = "failed";
      run.error = error instanceof Error ? error.message : "Adapter failed";
      run.record_counts = {};
    }
  }

  catalog = migrateProgramMappings(catalog, aliases, curriculumAliases);

  const universityRuns = await processUniversitySources(catalog, {
    fetcher: options.fetcher,
    now,
    force: options.force ?? false,
    dataDir,
    aliases,
    curriculumAliases,
  });
  catalog.sourceRuns = mergeRecords(catalog.sourceRuns, universityRuns);
  catalog.universities = catalog.universities.map(university => {
    const admissionsSource = selectAdmissionsSource([...registry.sources, ...catalog.universitySources.sources], university.id);
    return admissionsSource ? { ...university, admissions_url: admissionsSource.url } : university;
  });
  catalog = reconcileUnmappedPrograms(catalog);

  const documentEnrichment = await enrichCurriculumDetails(catalog.curriculumDisciplines, previous.curriculumDetails, {
    fetcher: options.fetcher,
    now,
    force: options.force,
    dataDir,
  });
  catalog.curriculumDetails = documentEnrichment.details;
  catalog.sourceRuns = mergeRecords(catalog.sourceRuns, documentEnrichment.runs);
  const curriculumRun = summary.runs.find(run => run.source_id === "hec-revised-curricula");
  if (curriculumRun) curriculumRun.warnings.push(...documentEnrichment.warnings);

  catalog.universities.sort((a, b) => a.name.localeCompare(b.name));
  catalog.curriculumDisciplines.sort((a, b) => a.name.localeCompare(b.name));
  catalog.degrees.sort((a, b) => a.name.localeCompare(b.name));
  catalog.programOfferings.sort((a, b) => a.id.localeCompare(b.id));
  catalog.unmappedPrograms.sort((a, b) => a.raw_name.localeCompare(b.raw_name));
  catalog.sourceRuns.sort((a, b) => b.started_at.localeCompare(a.started_at));
  catalog.sourceRuns = catalog.sourceRuns.slice(0, MAX_SOURCE_RUNS);

  const errors = validateGeneratedCatalog(catalog);
  if (errors.length > 0) throw new Error(`Generated admissions validation failed:\n${errors.join("\n")}`);

  const changedFiles: string[] = [];
  for (const [key, fileName] of Object.entries(GENERATED_FILES) as Array<[keyof PublishedCatalog, string]>) {
    if (writeJsonIfChanged(join(dataDir, "generated", fileName), catalog[key])) {
      changedFiles.push(`data/generated/${fileName}`);
    }
  }
  registry.updated_at = now().toISOString();
  if (writeJsonIfChanged(registryPath, registry)) changedFiles.push("data/source-registry.json");

  if (!process.env.VITEST && !dataDir.includes("test")) {
    try {
      syncCatalogToLocalDb(catalog, join(dataDir, "raahnuma.db"));
    } catch (err) {
      console.warn("Could not sync catalog to local SQLite DB during ingestion:", err);
    }
  }

  return { catalog, changedFiles, runs: summary.runs };
}

export async function validateSources(dataDir = findDataDir(process.cwd())): Promise<PublishedCatalog> {
  const registryPath = join(dataDir, "source-registry.json");
  const catalog = readGeneratedCatalog(dataDir);
  const registry = loadEffectiveSourceRegistry(registryPath, catalog.universitySources);
  const aliases = loadDegreeAliases(join(dataDir, "degree-aliases.json"), new Set(catalog.degrees.map(degree => degree.id)));
  const curriculumAliases = loadCurriculumAliases(join(dataDir, "curriculum-aliases.json"));
  const findMatchingSource = (url: string): SourceRegistryEntry | undefined => {
    const exact = registry.sources.find(source => source.url === url && source.official);
    if (exact) return exact;
    try {
      const parsed = new URL(url);
      return registry.sources.find(source => {
        if (!source.official) return false;
        return source.allowed_hosts.some(host => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`));
      });
    } catch {
      return undefined;
    }
  };

  for (const record of [
    ...catalog.universities,
    ...catalog.curriculumDisciplines,
    ...catalog.programOfferings,
    ...catalog.deadlines,
    ...catalog.meritRecords,
  ]) {
    const trust = (record as { trust?: { source_url?: string | null } }).trust;
    if (!trust?.source_url) continue;
    const matchingSource = findMatchingSource(trust.source_url);
    if (!matchingSource) throw new Error(`Record source is not registry-approved: ${trust.source_url}`);
    assertOfficialUrl(trust.source_url, matchingSource.allowed_hosts);
  }
  for (const detail of catalog.curriculumDetails) {
    if (detail.trust.source_url) assertOfficialUrl(detail.trust.source_url, ["hec.gov.pk", "accaglobal.com", "icap.org.pk", "pmdc.pk"]);
  }
  for (const program of catalog.programOfferings) {
    if (program.degree_id !== null && resolveDegreeId(program.raw_program_name, aliases) !== program.degree_id) {
      throw new Error(`Program ${program.id} has no unambiguous configured degree mapping`);
    }
    if (program.discipline_id && resolveDisciplineId(program.raw_program_name, curriculumAliases, catalog.curriculumDisciplines) !== program.discipline_id) {
      throw new Error(`Program ${program.id} has no unambiguous configured discipline mapping`);
    }
    if (program.degree_id === null && !program.discipline_id) throw new Error(`Program ${program.id} has no published mapping`);
    if (program.exam_pattern_source_url) {
      const source = findMatchingSource(program.exam_pattern_source_url);
      if (!source) throw new Error(`Program ${program.id} exam pattern is not registry-approved`);
      assertOfficialUrl(program.exam_pattern_source_url, source.allowed_hosts);
      if (!program.exam_pattern_last_verified) throw new Error(`Program ${program.id} exam pattern lacks a verification timestamp`);
    }
    if (program.course_details_source_url) {
      const source = findMatchingSource(program.course_details_source_url);
      if (!source) throw new Error(`Program ${program.id} course details are not registry-approved`);
      assertOfficialUrl(program.course_details_source_url, source.allowed_hosts);
      if (!program.course_details_last_verified) throw new Error(`Program ${program.id} course details lack a verification timestamp`);
    }
    for (const fee of program.fees ?? []) {
      const source = findMatchingSource(fee.source_url);
      if (!source) throw new Error(`Program ${program.id} fee ${fee.label} is not registry-approved`);
      assertOfficialUrl(fee.source_url, source.allowed_hosts);
      if (!fee.last_verified) throw new Error(`Program ${program.id} fee ${fee.label} lacks a verification timestamp`);
    }
  }
  const errors = validateGeneratedCatalog(catalog);
  if (errors.length > 0) throw new Error(`Generated admissions validation failed:\n${errors.join("\n")}`);
  return catalog;
}

export async function runSourceCheck(options: IngestionOptions = {}): Promise<void> {
  const report = await runIngestion(options);
  console.log(`Source ingestion complete: ${report.runs.length} runs, ${report.changedFiles.length} changed files.`);
}
