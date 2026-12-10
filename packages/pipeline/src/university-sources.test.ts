import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SourceRegistryEntrySchema, type SourceRegistry, type University } from "@raahnuma/schema";
import { adaptHecUniversityProfile, adaptHecUniversities } from "./adapters/hec-universities";
import {
  discoverAcademicSources,
  discoverAdmissionsSources,
  discoverCourseDetailSources,
  discoverFeeSources,
  discoverProgramSources,
  makeHecProfileSource,
  makeUniversityWebsiteSource,
  syncUniversitySources,
} from "./university-sources";
import type { AdapterContext, SourceCheckResult } from "./types";

const NOW = new Date("2026-11-25T12:00:00.000Z");

function university(overrides: Partial<University> = {}): University {
  return {
    id: "test_university",
    name: "Test University",
    name_ur: null,
    province: "Punjab",
    city: "Lahore",
    sector: "public",
    hec_recognized: true,
    recognition_notes: null,
    validity_date: null,
    website_url: "http://test.edu.pk/",
    admissions_url: null,
    hec_profile_url: "https://www.hec.gov.pk/english/universities/Pages/test.aspx",
    website_source_url: "https://www.hec.gov.pk/english/universities/Pages/test.aspx",
    logo_url: null,
    trust: {
      source_url: "https://www.hec.gov.pk/english/universities/pages/recognised.aspx",
      source_title: "HEC Recognized Universities",
      last_verified: NOW.toISOString(),
      retrieved_on: NOW.toISOString(),
      verified_by: "official-source-pipeline",
      status: "VERIFIED",
      confidence: "high",
      snapshot_ref: "a".repeat(64),
    },
    ...overrides,
  };
}

function checked(html: string): SourceCheckResult {
  return {
    run: {
      id: "run-1",
      source_id: "university-test_university-website",
      source_url: "https://test.edu.pk/",
      started_at: NOW.toISOString(),
      finished_at: NOW.toISOString(),
      status: "success",
      http_status: 200,
      content_hash: "a".repeat(64),
      record_counts: {},
      warnings: [],
      error: null,
    },
    html,
    text: html,
    contentHash: "a".repeat(64),
    finalUrl: "https://test.edu.pk/",
    etag: null,
    lastModified: null,
  };
}

describe("HEC university profile discovery", () => {
  it("captures actual card profile links and never synthesizes missing URLs", () => {
    const source = SourceRegistryEntrySchema.parse({
      id: "hec-universities",
      name: "HEC Universities",
      url: "https://www.hec.gov.pk/english/universities/pages/recognised.aspx",
      source_type: "hec_universities",
      university_id: null,
      enabled: true,
      schedule: "weekly",
      content_type: "html",
      official: true,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: "body", rows: ".university-content-control" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "Test", request_delay_ms: 0 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: null, content_hash: null },
    });
    const context: AdapterContext = {
      source,
      html: readFileSync(new URL("./__fixtures__/hec-universities.html", import.meta.url), "utf8"),
      text: "",
      retrievedAt: NOW.toISOString(),
      contentHash: "a".repeat(64),
      aliases: new Map(),
    };
    const result = adaptHecUniversities(context);

    expect(result.universities.map(item => item.hec_profile_url)).toEqual([
      "https://www.hec.gov.pk/english/universities/Pages/Islamabad/NUST.aspx",
      "https://www.hec.gov.pk/english/universities/Pages/Punjab/FAST.aspx",
      "https://www.hec.gov.pk/english/universities/Pages/Punjab/UET.aspx",
    ]);
  });

  it("extracts only the HEC-stated website and recognition metadata", () => {
    const source = makeHecProfileSource(university())!;
    const result = adaptHecUniversityProfile({
      source,
      html: `<main>
        <div data-name="Page Field: University Website"><a href="https://test.edu.pk/official">Official website</a></div>
        <div data-name="Page Field: Recognition Status">Recognized by HEC</div>
      </main>`,
      text: "",
      retrievedAt: NOW.toISOString(),
      contentHash: "a".repeat(64),
      aliases: new Map(),
    });

    expect(result.websiteUrl).toBe("https://test.edu.pk/official");
    expect(result.recognitionNotes).toBe("Recognized by HEC");
    expect(result.warnings).toEqual([]);
  });

  it("reports missing and invalid profile websites", () => {
    const source = makeHecProfileSource(university())!;
    const missing = adaptHecUniversityProfile({
      source,
      html: "<main>No website field</main>",
      text: "",
      retrievedAt: NOW.toISOString(),
      contentHash: "a".repeat(64),
      aliases: new Map(),
    });
    const invalid = adaptHecUniversityProfile({
      source,
      html: '<main><div data-name="Page Field: University Website"><a href="javascript:alert(1)">Website</a></div></main>',
      text: "",
      retrievedAt: NOW.toISOString(),
      contentHash: "a".repeat(64),
      aliases: new Map(),
    });

    expect(missing.websiteUrl).toBeNull();
    expect(missing.warnings).toHaveLength(1);
    expect(invalid.websiteUrl).toBeNull();
  });
});

describe("generated official university sources", () => {
  it("requires HEC provenance, upgrades HTTPS, and pins the exact official host", () => {
    expect(makeUniversityWebsiteSource(university({ website_source_url: null }))).toBeNull();
    expect(makeUniversityWebsiteSource(university({ website_source_url: "https://evil.test/profile" }))).toBeNull();
    expect(makeHecProfileSource(university({ hec_profile_url: null }))).toBeNull();

    const source = makeUniversityWebsiteSource(university())!;
    expect(source).toMatchObject({
      url: "https://test.edu.pk/",
      source_type: "university_admissions",
      university_id: "test_university",
      allowed_hosts: ["test.edu.pk"],
      schedule: "weekly",
    });
  });

  it("discovers at most three same-host admissions pages and preserves them without recursion", () => {
    const website = makeUniversityWebsiteSource(university())!;
    const sources = discoverAdmissionsSources(checked(`<main>
      <a href="/admissions/schedule">Admission Schedule</a>
      <a href="/important-dates">Important Dates</a>
      <a href="/apply">Apply Online</a>
      <a href="/admissions/extra">Admissions</a>
      <a href="https://evil.test/admissions">Admission Schedule</a>
      <a href="/contact">Contact us</a>
    </main>`), website, university());

    expect(sources.map(source => source.url)).toEqual([
      "https://test.edu.pk/admissions/schedule",
      "https://test.edu.pk/important-dates",
      "https://test.edu.pk/apply",
    ]);
    expect(sources.every(source => source.source_type === "university_admissions" && source.schedule === "daily")).toBe(true);
    expect(sources.every(source => source.patterns.admissions_parent === website.url)).toBe(true);
    expect(discoverAdmissionsSources(checked('<a href="/admissions/more">Admissions</a>'), sources[0], university())).toEqual([]);

    const previous: SourceRegistry = { version: 1, updated_at: NOW.toISOString(), sources: [website, ...sources] };
    const synced = syncUniversitySources([university()], previous, [], NOW);
    expect(synced.sources.filter(source => source.source_type === "university_admissions")).toHaveLength(4);
  });

  it("discovers same-host academic-policy links and rejects external or unrelated links", () => {
    const website = makeUniversityWebsiteSource(university())!;
    const sources = discoverAcademicSources(checked(`<main>
      <a href="/academic/exam-policy">Examination Policy</a>
      <a href="https://test.edu.pk/rules">Academic Regulations</a>
      <a href="https://evil.test/exam-policy">Exam Policy</a>
      <a href="/contact">Contact us</a>
    </main>`), website, university());

    expect(sources).toHaveLength(2);
    expect(sources.every(source => source.source_type === "university_academics")).toBe(true);
    expect(sources.every(source => source.allowed_hosts[0] === "test.edu.pk")).toBe(true);
    expect(sources.map(source => source.url)).toEqual([
      "https://test.edu.pk/academic/exam-policy",
      "https://test.edu.pk/rules",
    ]);
  });

  it("registers official program pages and fee structures on the HEC-supplied host", () => {
    const website = makeUniversityWebsiteSource(university())!;
    const programSources = discoverProgramSources(checked('<a href="/program/bs-computer-science">BS Computer Science</a>'), website, university(), [{
      id: "program_test",
      university_id: university().id,
      campus_id: null,
      degree_id: null,
      discipline_id: "curr_computer_science",
      raw_program_name: "BS Computer Science",
      shift: null,
      admissions_status: "unknown",
      recognition_status: "unknown",
      recognition_note: null,
      accreditation: null,
      official_program_url: "https://test.edu.pk/program/bs-computer-science",
      credit_hours: null,
      duration_years: null,
      last_seen_on_official_site: NOW.toISOString(),
      trust: university().trust,
    }]);
    const feeSources = discoverFeeSources(checked(`<main>
      <a href="/fees/prospectus.pdf">Fee Structure and Prospectus</a>
      <a href="/fees/other">Other charges</a>
      <a href="https://evil.test/fees">Fee Structure</a>
      <a href="/exam/fee">Examination Fee Notification</a>
    </main>`), website, university());

    expect(programSources).toHaveLength(1);
    expect(programSources[0]).toMatchObject({
      source_type: "university_programs",
      url: "https://test.edu.pk/program/bs-computer-science",
      allowed_hosts: ["test.edu.pk"],
    });
    expect(feeSources).toHaveLength(2);
    expect(feeSources[0]).toMatchObject({
      source_type: "university_fees",
      url: "https://test.edu.pk/fees/prospectus.pdf",
      content_type: "pdf",
    });
    expect(feeSources.every(source => source.allowed_hosts[0] === "test.edu.pk")).toBe(true);
  });

  it("links same-host curriculum documents to their official program page", () => {
    const program = SourceRegistryEntrySchema.parse({
      ...makeUniversityWebsiteSource(university())!,
      id: "university-test_university-program-bs-computer-science",
      url: "https://test.edu.pk/program/bs-computer-science",
      source_type: "university_programs",
    });
    const sources = discoverCourseDetailSources(checked(`<main>
      <a href="/documents/bs-computer-science.pdf">BS Computer Science Curriculum</a>
      <a href="/program/bs-computer-science/courses">Course Details</a>
      <a href="https://evil.test/curriculum.pdf">Curriculum</a>
      <a href="/contact">Contact us</a>
    </main>`), program, university());

    expect(sources).toHaveLength(2);
    expect(sources[0]).toMatchObject({
      source_type: "university_programs",
      url: "https://test.edu.pk/documents/bs-computer-science.pdf",
      content_type: "pdf",
      patterns: { program_url: "https://test.edu.pk/program/bs-computer-science" },
    });
    expect(sources.every(source => source.allowed_hosts[0] === "test.edu.pk")).toBe(true);
  });

  it("preserves fetch state and drops academic sources when website provenance disappears", () => {
    const website = makeUniversityWebsiteSource(university())!;
    const academic = discoverAcademicSources(checked('<a href="/rules">Academic Rules</a>'), website, university())[0];
    website.fetch_state = {
      etag: '"version"',
      last_modified: "Wed, 25 Nov 2026 10:00:00 GMT",
      last_checked_at: NOW.toISOString(),
      content_hash: "b".repeat(64),
    };
    const previous: SourceRegistry = { version: 1, updated_at: NOW.toISOString(), sources: [website, academic] };
    const synced = syncUniversitySources([university()], previous, [], NOW);

    expect(synced.sources.find(source => source.id === website.id)?.fetch_state).toEqual(website.fetch_state);
    expect(synced.sources.some(source => source.id === academic.id)).toBe(true);

    const removed = syncUniversitySources([university({ website_url: null, website_source_url: null })], previous, [], NOW);
    expect(removed.sources.map(source => source.id)).toEqual(["hec-profile-test_university"]);
  });
});
