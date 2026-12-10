import { describe, expect, it } from "vitest";
import { SourceRegistryEntrySchema, type CurriculumDiscipline, type CurriculumDetail } from "@raahnuma/schema";
import { validateGeneratedCatalog } from "./catalog-validation";
import type { PublishedCatalog } from "./types";

const NOW = "2026-11-25T12:00:00.000Z";
const trust = {
  source_url: "https://www.hec.gov.pk/curriculum-list",
  source_title: "HEC Revised Curriculum",
  last_verified: NOW,
  retrieved_on: NOW,
  verified_by: "official-source-pipeline",
  status: "VERIFIED" as const,
  confidence: "high" as const,
  snapshot_ref: "a".repeat(64),
};

function discipline(overrides: Partial<CurriculumDiscipline> = {}): CurriculumDiscipline {
  return {
    id: "curr_test",
    name: "Test Discipline",
    canonical_key: "test_discipline",
    aliases: ["Test Discipline", "Reviewed Test Alias"],
    revision_year: 2025,
    degree_levels: ["BS"],
    curriculum_url: "https://www.hec.gov.pk/test.pdf",
    draft: false,
    trust,
    ...overrides,
  };
}

function detail(overrides: Partial<CurriculumDetail> = {}): CurriculumDetail {
  return {
    id: "detail_curr_test",
    discipline_id: "curr_test",
    degree_level: "BS",
    duration_years: 4,
    semester_count: 8,
    course_count: 40,
    total_credit_hours: 130,
    academic_system: "semester",
    semesters: [],
    extraction_status: "extracted",
    counting_method: "Explicit HEC totals",
    draft: false,
    trust: {
      ...trust,
      source_url: "https://www.hec.gov.pk/test.pdf",
      source_title: "Test Discipline official HEC curriculum document",
    },
    ...overrides,
  };
}

function catalog(): PublishedCatalog {
  return {
    universities: [{
      id: "test_university",
      name: "Test University",
      name_ur: null,
      province: "Punjab",
      city: "Lahore",
      sector: "public",
      hec_recognized: true,
      recognition_notes: null,
      validity_date: null,
      website_url: "https://test.edu.pk/",
      admissions_url: null,
      hec_profile_url: "https://www.hec.gov.pk/english/universities/Pages/test.aspx",
      website_source_url: "https://www.hec.gov.pk/english/universities/Pages/test.aspx",
      logo_url: null,
      trust,
    }],
    curriculumDisciplines: [discipline()],
    curriculumDetails: [detail()],
    degrees: [],
    programOfferings: [{
      id: "program_test",
      university_id: "test_university",
      campus_id: null,
      degree_id: null,
      discipline_id: "curr_test",
      raw_program_name: "BS Test Discipline",
      shift: null,
      admissions_status: "unknown",
      recognition_status: "unknown",
      recognition_note: null,
      accreditation: null,
      official_program_url: "https://test.edu.pk/program",
      credit_hours: 130,
      duration_years: 4,
      academic_system: "semester",
      exam_components: ["Assessment includes mid-term examination."],
      exam_pattern_source_url: "https://test.edu.pk/exam-policy",
      exam_pattern_last_verified: NOW,
      last_seen_on_official_site: NOW,
      trust: {
        ...trust,
        source_url: "https://test.edu.pk/program",
        source_title: "Official program page",
      },
    }],
    deadlines: [],
    meritRecords: [],
    sourceRuns: [],
    unmappedPrograms: [],
    universitySources: { version: 1, updated_at: NOW, sources: [] },
  };
}

describe("canonical catalog validation", () => {
  it("accepts a valid canonical catalog with verified details", () => {
    expect(validateGeneratedCatalog(catalog())).toEqual([]);
  });

  it("rejects duplicate canonical keys and ambiguous aliases", () => {
    const duplicateKey = catalog();
    duplicateKey.curriculumDisciplines.push(discipline({ id: "curr_other", name: "Other Discipline", aliases: ["Other Discipline"] }));
    expect(validateGeneratedCatalog(duplicateKey)).toContain("Duplicate curriculum canonical key: test_discipline");

    const ambiguousAlias = catalog();
    ambiguousAlias.curriculumDisciplines.push(discipline({ id: "curr_other", name: "Other Discipline", canonical_key: "other", aliases: ["Reviewed Test Alias"] }));
    expect(validateGeneratedCatalog(ambiguousAlias)).toContain("Ambiguous curriculum alias: Reviewed Test Alias");
  });

  it("rejects stale documents, draft mismatches, and unverified extracted facts", () => {
    const stale = catalog();
    stale.curriculumDetails[0].trust.source_url = "https://www.hec.gov.pk/old.pdf";
    expect(validateGeneratedCatalog(stale)).toContain("Curriculum detail detail_curr_test does not use the selected latest curriculum document");

    const draftMismatch = catalog();
    draftMismatch.curriculumDisciplines[0].draft = true;
    expect(validateGeneratedCatalog(draftMismatch)).toContain("Curriculum detail detail_curr_test draft status does not match its latest discipline revision");

    const unverified = catalog();
    unverified.curriculumDetails[0].trust.status = "UNVERIFIED";
    expect(validateGeneratedCatalog(unverified).join("\n")).toContain("Extracted curriculum detail detail_curr_test lacks official verified provenance");
  });

  it("requires complete provenance for published exam patterns", () => {
    const missingSource = catalog();
    missingSource.programOfferings[0].exam_pattern_source_url = null;
    expect(validateGeneratedCatalog(missingSource)).toContain("Program program_test exam pattern lacks an official source");

    const missingTimestamp = catalog();
    missingTimestamp.programOfferings[0].exam_pattern_last_verified = null;
    expect(validateGeneratedCatalog(missingTimestamp)).toContain("Program program_test exam pattern lacks a verification timestamp");
  });

  it("requires complete provenance for published university courses and fees", () => {
    const missingCourseSource = catalog();
    missingCourseSource.programOfferings[0].semester_count = 8;
    expect(validateGeneratedCatalog(missingCourseSource)).toContain("Program program_test course details lack an official source");

    const missingCourseTimestamp = catalog();
    missingCourseTimestamp.programOfferings[0].semester_count = 8;
    missingCourseTimestamp.programOfferings[0].course_details_source_url = "https://test.edu.pk/program";
    expect(validateGeneratedCatalog(missingCourseTimestamp)).toContain("Program program_test course details lack a verification timestamp");

    const missingFeeProvenance = catalog();
    missingFeeProvenance.programOfferings[0].fees = [{
      label: "Tuition Fee",
      amount: 4_000,
      currency: "PKR",
      frequency: "per_semester",
      source_url: "https://test.edu.pk/fees",
      last_verified: NOW,
    }];
    missingFeeProvenance.programOfferings[0].fees[0].last_verified = "";
    expect(validateGeneratedCatalog(missingFeeProvenance)).toContain("Program program_test fee Tuition Fee lacks official provenance");
  });

  it("validates generated university sources against HEC-supplied provenance", () => {
    const invalid = catalog();
    invalid.universitySources.sources.push({
      id: "university-test_university-website",
      name: "Test University official website",
      url: "https://test.edu.pk/",
      source_type: "university_admissions",
      university_id: "test_university",
      enabled: true,
      schedule: "weekly",
      content_type: "html",
      official: true,
      allowed_hosts: ["test.edu.pk"],
      selectors: { content: "body" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "Test", request_delay_ms: 0 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: null, content_hash: null },
    });
    invalid.universities[0].website_source_url = null;
    expect(validateGeneratedCatalog(invalid)).toContain("University source university-test_university-website has no HEC-supplied website provenance");
  });

  it("allows official subdomains but rejects lookalike university hosts", () => {
    const valid = catalog();
    valid.universitySources.sources.push({
      id: "university-test-admissions",
      name: "Test University admissions",
      url: "https://admissions.test.edu.pk/schedule",
      source_type: "university_admissions",
      university_id: "test_university",
      enabled: true,
      schedule: "daily",
      content_type: "html",
      official: true,
      allowed_hosts: ["test.edu.pk"],
      selectors: { content: "body" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "Test", request_delay_ms: 0 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: null, content_hash: null },
    });
    expect(validateGeneratedCatalog(valid)).toEqual([]);

    const invalid = structuredClone(valid);
    invalid.universitySources.sources[0].url = "https://test.edu.pk.evil.test/schedule";
    expect(validateGeneratedCatalog(invalid).join("\n")).toContain("University source university-test-admissions");
  });

  it("allows university academic-policy sources in the shared registry schema", () => {
    const source = SourceRegistryEntrySchema.parse({
      id: "university-test-academic",
      name: "Examination policy",
      url: "https://test.edu.pk/exam-policy",
      source_type: "university_academics",
      university_id: "test_university",
      enabled: true,
      schedule: "weekly",
      content_type: "html",
      official: true,
      allowed_hosts: ["test.edu.pk"],
      selectors: { content: "body" },
      patterns: {},
      robots_policy: { respect: true, user_agent: "Test", request_delay_ms: 0 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: null, content_hash: null },
    });
    expect(source.university_id).toBe("test_university");
  });
});
