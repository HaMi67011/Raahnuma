import { describe, expect, it } from "vitest";
import type { ProgramOffering } from "@raahnuma/schema";
import {
  applyUniversityProgramDetails,
  extractPerProgramFees,
  extractProgramFees,
  extractUniversityProgramDetails,
} from "./university-program-details";
import { htmlToText } from "./normalization";

const SOURCE_URL = "https://test.edu.pk/program/bs-computer-science";
const VERIFIED_AT = "2026-11-27T10:00:00.000Z";

function offering(overrides: Partial<ProgramOffering> = {}): ProgramOffering {
  return {
    id: "program_test_bs_computer_science",
    university_id: "test_university",
    campus_id: null,
    degree_id: null,
    discipline_id: "curr_computer_science",
    raw_program_name: "BS Computer Science",
    shift: null,
    admissions_status: "unknown",
    recognition_status: "unknown",
    recognition_note: null,
    accreditation: null,
    official_program_url: SOURCE_URL,
    credit_hours: null,
    duration_years: null,
    last_seen_on_official_site: VERIFIED_AT,
    trust: {
      source_url: SOURCE_URL,
      source_title: "Official program page",
      last_verified: VERIFIED_AT,
      retrieved_on: VERIFIED_AT,
      verified_by: "official-source-pipeline",
      status: "VERIFIED",
      confidence: "high",
      snapshot_ref: "a".repeat(64),
    },
    ...overrides,
  };
}

describe("official university program details", () => {
  it("extracts explicit fee amounts, currency, frequency, and provenance", () => {
    const fees = extractProgramFees({
      text: "Admission Fee: Rs. 25,000\nTuition Fee: PKR 5,500 per semester\nSecurity Deposit: 10,000/-",
      sourceUrl: SOURCE_URL,
      verifiedAt: VERIFIED_AT,
    });

    expect(fees).toEqual([
      { label: "Admission Fee", amount: 25_000, currency: "PKR", frequency: "one_time", source_url: SOURCE_URL, last_verified: VERIFIED_AT },
      { label: "Tuition Fee", amount: 5_500, currency: "PKR", frequency: "per_semester", source_url: SOURCE_URL, last_verified: VERIFIED_AT },
      { label: "Security Deposit", amount: 10_000, currency: null, frequency: "one_time", source_url: SOURCE_URL, last_verified: VERIFIED_AT },
    ]);
  });

  it("preserves large fee amounts while normalizing HTML text", () => {
    const html = "<main><p>Tuition Fee: 1000000</p><p>Phone: 03001234567</p></main>";
    expect(htmlToText(html)).toContain("[REDACTED_PHONE]");
    const fees = extractProgramFees({
      text: "",
      html,
      sourceUrl: SOURCE_URL,
      verifiedAt: VERIFIED_AT,
    });

    expect(fees).toHaveLength(1);
    expect(fees[0].amount).toBe(1_000_000);
  });

  it("publishes only fees explicitly stated per program", () => {
    const fees = extractPerProgramFees({
      text: [
        "Business Administration",
        "Application Fee: Rs. 3,000/- per program.",
        "Tuition Fee: PKR 50,000 per semester",
      ].join("\n"),
      sourceUrl: "https://test.edu.pk/admissions",
      verifiedAt: VERIFIED_AT,
    });

    expect(fees).toEqual([
      { label: "Application Fee", amount: 3_000, currency: "PKR", frequency: "one_time", source_url: "https://test.edu.pk/admissions", last_verified: VERIFIED_AT },
    ]);
  });

  it("keeps fees tied to the named program and skips ambiguous ranges", () => {
    const fees = extractProgramFees({
      text: [
        "BS Computer Science",
        "Admission Fee: Rs. 20,000",
        "Tuition Fee: Rs. 4,000 per semester",
        "BA Political Science",
        "Admission Fee: Rs. 30,000",
        "Total Fee: Rs. 50,000 - 60,000",
      ].join("\n"),
      sourceUrl: "https://test.edu.pk/fees",
      verifiedAt: VERIFIED_AT,
      programName: "BS Computer Science",
    });

    expect(fees.map(fee => fee.amount)).toEqual([20_000, 4_000]);
  });

  it("selects the stated fee amount instead of nearby years or credit totals", () => {
    const fees = extractProgramFees({
      text: [
        "Admission Fee 2026: Rs. 20,000",
        "Tuition Fee for 130 credit hours: PKR 25,000",
      ].join("\n"),
      sourceUrl: SOURCE_URL,
      verifiedAt: VERIFIED_AT,
    });

    expect(fees.map(fee => fee.amount)).toEqual([20_000, 25_000]);
  });

  it("extracts course rows only from a complete consecutive scheme", () => {
    const details = extractUniversityProgramDetails({
      text: "",
      html: `<main>
        <h1>BS Computer Science</h1>
        <p>Program Duration: 4 years. Total Semesters: 2. Total Credit Hours: 6.</p>
        <h2>Semester 1</h2><p>CS-101 Introduction to Computing 3</p>
        <h2>Semester 2</h2><p>CS-102 Data Structures 3</p>
        <p>Semester-based system. Assessment includes mid-term examination and final examination.</p>
      </main>`,
      sourceUrl: SOURCE_URL,
      verifiedAt: VERIFIED_AT,
    });

    expect(details).toMatchObject({
      duration_years: 4,
      semester_count: 2,
      course_count: 2,
      credit_hours: 6,
      academic_system: "semester",
    });
    expect(details.courses.map(course => [course.semester_number, course.code, course.credit_hours])).toEqual([
      [1, "CS-101", 3],
      [2, "CS-102", 3],
    ]);
    expect(details.exam_components.join(" ")).toContain("mid-term examination");
  });

  it("keeps HTML fee rows within the named program block", () => {
    const fees = extractProgramFees({
      text: "",
      html: `<main>
        <h2>BS Computer Science</h2><p>Tuition Fee: PKR 4,000 per semester</p>
        <h2>BS Software Engineering</h2><p>Tuition Fee: PKR 8,000 per semester</p>
      </main>`,
      sourceUrl: "https://test.edu.pk/fees",
      verifiedAt: VERIFIED_AT,
      programName: "BS Computer Science",
    });

    expect(fees).toHaveLength(1);
    expect(fees[0]).toMatchObject({ label: "Tuition Fee", amount: 4_000, frequency: "per_semester" });
  });

  it("merges verified details without duplicating fees from the same source", () => {
    const first = extractUniversityProgramDetails({
      text: "Admission Fee: Rs. 20,000\nTuition Fee: Rs. 4,000 per semester",
      sourceUrl: SOURCE_URL,
      verifiedAt: VERIFIED_AT,
    });
    const updated = applyUniversityProgramDetails(offering(), first, { sourceUrl: SOURCE_URL, verifiedAt: VERIFIED_AT });
    const replacement = extractUniversityProgramDetails({
      text: "Admission Fee: Rs. 25,000",
      sourceUrl: SOURCE_URL,
      verifiedAt: "2026-11-27T11:00:00.000Z",
    });
    const merged = applyUniversityProgramDetails(updated, replacement, {
      sourceUrl: SOURCE_URL,
      verifiedAt: "2026-11-27T11:00:00.000Z",
    });

    expect(merged.fees).toHaveLength(1);
    expect(merged.fees?.[0]).toMatchObject({ label: "Admission Fee", amount: 25_000 });
  });
});
