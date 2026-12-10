import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceRegistrySchema, type SourceRegistryEntry } from "@raahnuma/schema";
import { loadDegreeAliases, normalizeProgramName } from "./aliases";
import { readGeneratedCatalog, validateGeneratedCatalog } from "./catalog-validation";
import { runIngestion, validateSources } from "./ingest";
import { stableId } from "./trust";
import type { Fetcher } from "./types";

const NOW = new Date("2026-11-25T12:00:00.000Z");
const tempDirs: string[] = [];
const aliasConfiguration = readFileSync(new URL("../../../data/degree-aliases.json", import.meta.url), "utf8");
const curriculumAliasConfiguration = readFileSync(new URL("../../../data/curriculum-aliases.json", import.meta.url), "utf8");

afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function fixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
}

function makeSource(overrides: Partial<SourceRegistryEntry> = {}): SourceRegistryEntry {
  return SourceRegistrySchema.parse({
    version: 1,
    updated_at: NOW.toISOString(),
    sources: [{
      id: "test-admissions",
      name: "Test Official Admissions",
      url: "https://admission.uet.edu.pk/program/1",
      source_type: "university_admissions",
      university_id: "uet_lahore",
      enabled: true,
      schedule: "daily",
      content_type: "html",
      official: true,
      allowed_hosts: ["uet.edu.pk"],
      selectors: {
        content: "main, body",
        program_links: "a[href]",
        program_options: "select option",
      },
      patterns: {},
      robots_policy: {
        respect: true,
        user_agent: "RaahnumaTestBot/1.0",
        request_delay_ms: 0,
      },
      fetch_state: {
        etag: null,
        last_modified: null,
        last_checked_at: null,
        content_hash: null,
      },
      ...overrides,
    }],
  }).sources[0];
}

function makeDataDir(sources: SourceRegistryEntry[]): string {
  const directory = mkdtempSync(join(tmpdir(), "raahnuma-ingest-test-"));
  tempDirs.push(directory);
  mkdirSync(join(directory, "generated"), { recursive: true });
  writeFileSync(join(directory, "source-registry.json"), JSON.stringify({
    version: 1,
    updated_at: NOW.toISOString(),
    sources,
  }, null, 2));
  writeFileSync(join(directory, "degree-aliases.json"), aliasConfiguration);
  writeFileSync(join(directory, "curriculum-aliases.json"), curriculumAliasConfiguration);
  return directory;
}

function htmlFetcher(html: string, status = 200): Fetcher {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/robots.txt")) return new Response("Not found", { status: 404 });
    return new Response(html, { status, headers: { "Content-Type": "text/html" } });
  });
}

function atOffset(hours: number): () => Date {
  return () => new Date(NOW.getTime() + hours * 60 * 60 * 1000);
}

describe("ingestion publishing and preservation", () => {
  it("preserves prior admissions facts when changed extraction omits them or later fails", async () => {
    const source = makeSource();
    const dataDir = makeDataDir([source]);
    const first = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher(fixture("university-admissions.html")),
    });

    expect(first.runs[0].status).toBe("success");
    expect(first.catalog.programOfferings).toHaveLength(2);
    expect(first.catalog.deadlines).toHaveLength(2);
    expect(first.catalog.meritRecords).toHaveLength(1);
    expect(first.catalog.unmappedPrograms).toHaveLength(1);
    expect(first.changedFiles.length).toBeGreaterThanOrEqual(8);
    await expect(validateSources(dataDir)).resolves.toBeDefined();

    const missingFactsHtml = `
      <main>
        <h1>Fall 2026 Admissions</h1>
        <a href="/program/bs-computer-science">BS Computer Science</a>
      </main>`;
    const second = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(1),
      fetcher: htmlFetcher(missingFactsHtml),
    });
    const computerScience = second.catalog.programOfferings.find(program => program.degree_id === "bs_computer_science");

    expect(second.runs[0].status).toBe("success");
    expect(computerScience?.admissions_status).toBe("open");
    expect(second.catalog.deadlines).toEqual(first.catalog.deadlines);
    expect(second.catalog.meritRecords).toEqual(first.catalog.meritRecords);
    expect(second.catalog.programOfferings).toHaveLength(2);

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failed = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(2),
      fetcher: htmlFetcher("Unavailable", 503),
    });
    const persisted = readGeneratedCatalog(dataDir);

    expect(failed.runs[0].status).toBe("failed");
    expect(failed.runs[0].http_status).toBe(503);
    expect(failed.catalog.deadlines).toEqual(first.catalog.deadlines);
    expect(failed.catalog.meritRecords).toEqual(first.catalog.meritRecords);
    expect(persisted.programOfferings).toEqual(second.catalog.programOfferings);
    expect(persisted.deadlines).toEqual(first.catalog.deadlines);
  });

  it("rekeys corrected postgraduate mappings while preserving linked facts", async () => {
    const source = makeSource({
      id: "fast-admissions",
      url: "https://www.nu.edu.pk/admissions/",
      university_id: "fast_nu",
      allowed_hosts: ["nu.edu.pk"],
    });
    const dataDir = makeDataDir([source]);
    await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher(fixture("university-admissions.html")),
    });
    const seeded = readGeneratedCatalog(dataDir);
    const original = seeded.programOfferings.find(program => program.degree_id === "bs_computer_science")!;
    const originalDeadline = seeded.deadlines.find(deadline => deadline.program_id === original.id)!;
    const originalMerit = seeded.meritRecords.find(record => record.program_id === original.id)!;
    const rawName = "Master of Science (Computer Science)";
    const oldId = stableId("program", "fast_nu", "bs_computer_science", normalizeProgramName(rawName));
    const newId = stableId("program", "fast_nu", "curr_computer_science", normalizeProgramName(rawName));
    seeded.curriculumDisciplines = [{
      id: "curr_computer_science",
      name: "Computer Science",
      revision_year: 2026,
      degree_levels: ["BS", "MS"],
      curriculum_url: "https://www.hec.gov.pk/computer-science.pdf",
      draft: false,
      canonical_key: "computer_science",
      aliases: ["Computer Science"],
      trust: { ...original.trust, source_url: source.url },
    }];
    seeded.programOfferings = [{
      ...original,
      id: oldId,
      raw_program_name: rawName,
      degree_id: "bs_computer_science",
      discipline_id: "curr_computer_science",
      semester_count: 2,
      course_count: 1,
      course_details_source_url: source.url,
      course_details_last_verified: NOW.toISOString(),
      courses: [{ semester_number: 1, code: "CS-101", title: "Computing", credit_hours: 3, course_type: null }],
      fees: [{ label: "Application Fee", amount: 3000, currency: "PKR", frequency: "one_time", source_url: source.url, last_verified: NOW.toISOString() }],
    }];
    seeded.deadlines = [{
      ...originalDeadline,
      id: stableId("deadline", oldId, originalDeadline.cycle_label ?? "", originalDeadline.type, originalDeadline.date),
      program_id: oldId,
    }];
    seeded.meritRecords = [{
      ...originalMerit,
      id: stableId("merit", oldId, originalMerit.cycle_label, originalMerit.list_round, originalMerit.seat_type),
      program_id: oldId,
    }];
    writeFileSync(join(dataDir, "generated", "curriculum-disciplines.json"), JSON.stringify(seeded.curriculumDisciplines, null, 2));
    writeFileSync(join(dataDir, "generated", "program-offerings.json"), JSON.stringify(seeded.programOfferings, null, 2));
    writeFileSync(join(dataDir, "generated", "deadlines.json"), JSON.stringify(seeded.deadlines, null, 2));
    writeFileSync(join(dataDir, "generated", "merit-records.json"), JSON.stringify(seeded.meritRecords, null, 2));

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const migrated = await runIngestion({ dataDir, force: true, now: atOffset(1), fetcher: htmlFetcher("Unavailable", 503) });
    const offering = migrated.catalog.programOfferings[0];

    expect(migrated.runs[0].status).toBe("failed");
    expect(offering).toMatchObject({
      id: newId,
      degree_id: null,
      discipline_id: "curr_computer_science",
      semester_count: 2,
      course_count: 1,
    });
    expect(offering.courses).toHaveLength(1);
    expect(offering.fees).toEqual([expect.objectContaining({ amount: 3000, source_url: source.url })]);
    expect(migrated.catalog.deadlines[0].program_id).toBe(newId);
    expect(migrated.catalog.meritRecords[0].program_id).toBe(newId);
    await expect(validateSources(dataDir)).resolves.toBeDefined();
    expect(migrated.catalog.programOfferings.some(program => program.id === oldId)).toBe(false);
    expect(readGeneratedCatalog(dataDir).programOfferings.some(program => program.id === oldId)).toBe(false);
  });

  it("removes unmapped postgraduate offerings and retains them only for review", async () => {
    const source = makeSource();
    const dataDir = makeDataDir([source]);
    await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher(fixture("university-admissions.html")),
    });
    const seeded = readGeneratedCatalog(dataDir);
    const original = seeded.programOfferings.find(program => program.degree_id === "bs_computer_science")!;
    seeded.programOfferings = [{
      ...original,
      raw_program_name: "Master of Science (Data Science)",
      degree_id: "bs_data_science",
      discipline_id: null,
    }];
    writeFileSync(join(dataDir, "generated", "program-offerings.json"), JSON.stringify(seeded.programOfferings, null, 2));

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const migrated = await runIngestion({ dataDir, force: true, now: atOffset(1), fetcher: htmlFetcher("Unavailable", 503) });
    const review = migrated.catalog.unmappedPrograms.find(program => program.raw_name === "Master of Science (Data Science)");

    expect(migrated.catalog.programOfferings).toEqual([]);
    expect(migrated.catalog.deadlines).toEqual([]);
    expect(migrated.catalog.meritRecords).toEqual([]);
    expect(review).toMatchObject({
      university_id: "uet_lahore",
      suggested_degree_id: null,
      status: "pending",
      trust: { status: "NEEDS_REVIEW", verified_by: null },
    });
    await expect(validateSources(dataDir)).resolves.toBeDefined();
  });

  it("replaces stale records only after a successful HEC catalog snapshot", async () => {
    const source = makeSource({
      id: "hec-universities",
      name: "HEC Recognized Universities",
      url: "https://www.hec.gov.pk/english/universities/pages/recognised.aspx",
      source_type: "hec_universities",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: {
        content: "main, body",
        rows: ".university-content-control",
        name: ".desc",
        province: ".card-actions li",
      },
    });
    const dataDir = makeDataDir([source]);
    const first = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher(fixture("hec-universities.html")),
    });
    const stale = {
      ...first.catalog.universities[0],
      id: "uni_stale_test",
      name: "Stale Test University",
      trust: {
        ...first.catalog.universities[0].trust,
        source_url: source.url,
      },
    };
    const seededCatalog = readGeneratedCatalog(dataDir);
    seededCatalog.universities.push(stale);
    writeFileSync(join(dataDir, "generated", "universities.json"), JSON.stringify(seededCatalog.universities, null, 2));

    const nextSnapshot = `
      <main>
        <div class="university-content-control" data-position="National University of Sciences &amp; Technology">
          <ul class="card-actions">
            <li Province="Islamabad Capital Territory" City="Islamabad" Sector="Public">Islamabad</li>
          </ul>
        </div>
      </main>`;
    const second = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(1),
      fetcher: htmlFetcher(nextSnapshot),
    });

    expect(second.runs[0].status).toBe("success");
    expect(second.catalog.universities.some(university => university.id === "uni_stale_test")).toBe(false);
    expect(second.catalog.universities.find(university => university.id === "nust")?.hec_recognized).toBe(true);
    expect(second.catalog.universities.some(university => university.id === "fast_nu")).toBe(true);
    expect(second.catalog.universities.some(university => university.id === "uet_lahore")).toBe(true);

    const malformed = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(2),
      fetcher: htmlFetcher("<main><p>Catalog layout changed</p></main>"),
    });
    expect(malformed.runs[0].status).toBe("failed");
    expect(malformed.runs[0].error).toContain("previous published values were preserved");
    expect(malformed.catalog.universities).toEqual(second.catalog.universities);
  });

  it("stages HEC profiles into official websites, academic policies, and verified exam patterns", async () => {
    const source = makeSource({
      id: "hec-universities",
      name: "HEC Recognized Universities",
      url: "https://www.hec.gov.pk/english/universities/pages/recognised.aspx",
      source_type: "hec_universities",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: "main, body", rows: ".university-content-control", name: ".desc", province: ".card-actions li" },
    });
    const dataDir = makeDataDir([source]);
    const hosts: Record<string, string> = {
      "NUST.aspx": "nust.edu.pk",
      "FAST.aspx": "fast.edu.pk",
      "UET.aspx": "uet.edu.pk",
    };
    const fetcher: Fetcher = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
      if (parsed.hostname === "www.hec.gov.pk" && parsed.pathname.includes("/Pages/")) {
        const fileName = parsed.pathname.split("/").at(-1) ?? "";
        const host = hosts[fileName];
        return new Response(`<main><div data-name="Page Field: University Website"><a href="https://${host}/">Official website</a></div></main>`, { status: 200 });
      }
      if (parsed.hostname === "www.hec.gov.pk") return new Response(fixture("hec-universities.html"), { status: 200 });
      if (parsed.pathname.endsWith("/admissions/schedule")) {
        return new Response("<main><h1>Fall 2026 Admissions for all undergraduate programs</h1><p>Application closing date: 19 Nov 2026</p></main>", { status: 200 });
      }
      if (parsed.pathname.endsWith("/exam-policy")) {
        return new Response("<main>Semester system. Assessment includes mid-term examination and final examination.</main>", { status: 200 });
      }
      if (parsed.pathname.endsWith("/program/bs-computer-science/courses")) {
        return new Response(`<main>
          <h1>BS Computer Science Course Details</h1>
          <h2>Semester 1</h2><p>CS-101 Introduction to Computing 3</p>
          <h2>Semester 2</h2><p>CS-102 Data Structures 3</p>
        </main>`, { status: 200 });
      }
      if (parsed.pathname.endsWith("/program/bs-computer-science")) {
        return new Response(`<main>
          <h1>BS Computer Science</h1>
          <p>Program Duration: 4 years. Total Semesters: 2. Total Credit Hours: 130.</p>
          <p>Admission Fee: Rs. 20,000</p>
          <a href="/program/bs-computer-science/courses">Course Details</a>
        </main>`, { status: 200 });
      }
      if (parsed.pathname.endsWith("/fees")) {
        return new Response("<main><h2>BS Computer Science</h2><p>Tuition Fee: PKR 4,000 per semester</p></main>", { status: 200 });
      }
      return new Response(`<main>
        <a href="/program/bs-computer-science">BS Computer Science</a>
        <a href="/admissions/schedule">Admission Schedule</a>
        <p>Program Duration: 4 years. Total Credit Hours: 130.</p>
        <a href="/exam-policy">Examination Policy</a>
        <a href="/fees">Fee Structure</a>
      </main>`, { status: 200 });
    });
    const report = await runIngestion({ dataDir, force: true, now: atOffset(0), fetcher });
    const persisted = readGeneratedCatalog(dataDir);

    expect(report.catalog.universities.filter(university => university.website_url).length).toBeGreaterThanOrEqual(3);
    expect(persisted.universitySources.sources.filter(item => item.source_type === "hec_university_profiles")).toHaveLength(3);
    expect(persisted.universitySources.sources.filter(item => item.source_type === "university_admissions")).toHaveLength(6);
    expect(persisted.universitySources.sources.filter(item => item.source_type === "university_academics")).toHaveLength(3);
    expect(persisted.universitySources.sources.filter(item => item.source_type === "university_programs")).toHaveLength(6);
    expect(persisted.universitySources.sources.filter(item => item.source_type === "university_fees")).toHaveLength(3);
    expect(persisted.programOfferings).toHaveLength(3);
    expect(persisted.deadlines).toHaveLength(3);
    expect(persisted.deadlines.every(deadline => deadline.type === "application_close" && deadline.cycle_label === "Fall 2026")).toBe(true);
    expect(persisted.universities.filter(university => university.website_url).every(university => university.admissions_url?.endsWith("/admissions/schedule"))).toBe(true);
    expect(persisted.programOfferings.every(program => program.academic_system === "semester")).toBe(true);
    expect(persisted.programOfferings.every(program => program.course_count === 2 && program.courses?.length === 2)).toBe(true);
    expect(persisted.programOfferings.every(program => program.course_details_source_url?.endsWith("/program/bs-computer-science/courses"))).toBe(true);
    expect(persisted.programOfferings.every(program => program.fees?.some(fee => fee.amount === 20_000))).toBe(true);
    expect(persisted.programOfferings.every(program => program.fees?.some(fee => fee.amount === 4_000 && fee.frequency === "per_semester"))).toBe(true);
    expect(persisted.programOfferings.every(program => program.exam_pattern_source_url?.endsWith("/exam-policy"))).toBe(true);
    await expect(validateSources(dataDir)).resolves.toBeDefined();
  }, 30_000);

  it("rejects invalid generated records and ambiguous alias configuration", async () => {
    const dataDir = makeDataDir([makeSource()]);
    const report = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher(fixture("university-admissions.html")),
    });
    const invalid = structuredClone(report.catalog);
    invalid.universities.push(structuredClone(invalid.universities[0]));
    invalid.programOfferings[0].degree_id = "missing_degree";
    invalid.deadlines[0].program_id = "missing_program";
    invalid.meritRecords[0].scale_max = 10;
    const errors = validateGeneratedCatalog(invalid);

    expect(errors).toContain("universities: duplicate ID fast_nu");
    expect(errors.some(error => error.includes("references unknown degree missing_degree"))).toBe(true);
    expect(errors.some(error => error.includes("Deadline references unknown program missing_program"))).toBe(true);
    expect(errors.some(error => error.includes("invalid closing aggregate"))).toBe(true);

    const aliasPath = join(dataDir, "ambiguous-aliases.json");
    writeFileSync(aliasPath, JSON.stringify({
      version: 1,
      aliases: [
        { alias: "BS Computer Science", degree_id: "bs_computer_science" },
        { alias: "Computer Science", degree_id: "bs_cybersecurity" },
      ],
    }));
    expect(() => loadDegreeAliases(aliasPath, new Set(["bs_computer_science", "bs_cybersecurity"])))
      .toThrow("Ambiguous degree alias");
  });

  it("preserves exam provenance atomicity across merged equivalent offerings", async () => {
    const source = makeSource();
    const dataDir = makeDataDir([source]);
    // Seed with two identical stripped names but different exam provenance
    const base = {
      id: "program_base",
      university_id: "uni_abasyn_university",
      campus_id: null,
      degree_id: null,
      discipline_id: "curr_psychology",
      raw_program_name: "Psychology",
      shift: null,
      admissions_status: "unknown",
      recognition_status: "unknown",
      recognition_note: "HEC university recognition is separate from program-level accreditation.",
      accreditation: null,
      official_program_url: "https://abasyn.edu.pk/programs/education",
      credit_hours: null,
      duration_years: null,
      semester_count: null,
      course_count: null,
      course_details_source_url: null,
      course_details_last_verified: null,
      fees: [],
      academic_system: null,
      exam_components: [],
      exam_pattern_source_url: null,
      exam_pattern_last_verified: null,
      last_seen_on_official_site: NOW.toISOString(),
      trust: {
        source_url: "https://abasyn.edu.pk/programs/education",
        source_title: "Abasyn University Education Program",
        last_verified: NOW.toISOString(),
        retrieved_on: NOW.toISOString(),
        verified_by: "test-ingestion",
        status: "VERIFIED",
        confidence: "high",
        snapshot_ref: "test-hash",
      },
    };
    const withExam = {
      ...base,
      id: "program_with_exam",
      raw_program_name: "Master of Science in Psychology",
      academic_system: "semester",
      exam_components: ["Mid-term examination"],
      exam_pattern_source_url: "https://lgu.edu.pk/exam-policy",
      exam_pattern_last_verified: NOW.toISOString(),
    };
    const withoutExam = {
      ...base,
      id: "program_without_exam",
      raw_program_name: "MSc Psychology",
      academic_system: null,
      exam_components: [],
      exam_pattern_source_url: null,
      exam_pattern_last_verified: null,
    };
    const seeded = readGeneratedCatalog(dataDir);
    seeded.universities = [{
      id: "uni_abasyn_university",
      name: "Abasyn University",
      name_ur: null,
      province: "Khyber Pakhtunkhwa",
      city: "Peshawar",
      sector: "private",
      hec_recognized: true,
      recognition_notes: null,
      validity_date: null,
      website_url: "https://abasyn.edu.pk",
      admissions_url: null,
      hec_profile_url: null,
      website_source_url: null,
      logo_url: null,
      trust: {
        source_url: "https://www.hec.gov.pk/universities",
        source_title: "HEC Recognized Universities",
        last_verified: NOW.toISOString(),
        retrieved_on: NOW.toISOString(),
        verified_by: "official-source-pipeline",
        status: "VERIFIED",
        confidence: "high",
        snapshot_ref: "test-hash",
      },
    }];
    seeded.curriculumDisciplines = [{
      id: "curr_psychology",
      name: "Psychology",
      canonical_key: "psychology",
      revision_year: 2024,
      degree_levels: ["AD", "BS", "MS"],
      curriculum_url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Documents/2024-2025/Psychology.pdf",
      draft: false,
      aliases: ["Psychology"],
      revision_history: [],
      trust: {
        source_url: "https://www.hec.gov.pk/curricula",
        source_title: "HEC Curricula",
        last_verified: NOW.toISOString(),
        retrieved_on: NOW.toISOString(),
        verified_by: "test",
        status: "VERIFIED",
        confidence: "high",
        snapshot_ref: "test-hash",
      },
    }];
    seeded.programOfferings = [withExam, withoutExam];
    writeFileSync(join(dataDir, "generated", "universities.json"), JSON.stringify(seeded.universities, null, 2));
    writeFileSync(join(dataDir, "generated", "curriculum-disciplines.json"), JSON.stringify(seeded.curriculumDisciplines, null, 2));
    writeFileSync(join(dataDir, "generated", "program-offerings.json"), JSON.stringify(seeded.programOfferings, null, 2));

    // Run ingestion — this should merge them and preserve atomicity
    const result = await runIngestion({
      dataDir,
      force: true,
      now: atOffset(0),
      fetcher: htmlFetcher("<main><p>No changes</p></main>"),
    });

    // The merged record must have full provenance from the 'withExam' record
    const merged = result.catalog.programOfferings[0];
    expect(merged.exam_pattern_source_url).toBe("https://lgu.edu.pk/exam-policy");
    expect(merged.exam_pattern_last_verified).toBe(NOW.toISOString());
    expect(merged.academic_system).toBe("semester");
    expect(merged.exam_components).toEqual(["Mid-term examination"]);
    expect(merged.raw_program_name).toBe("MSc Psychology");
  });
});
