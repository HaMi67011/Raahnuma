import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import type { CurriculumDetail, CurriculumDiscipline } from "@raahnuma/schema";
import { enrichCurriculumDetails, parseCurriculumText } from "./curriculum-documents";
import { extractDocumentText } from "./normalization";
import type { Fetcher } from "./types";

const NOW = new Date("2026-11-25T12:00:00.000Z");
const legacyDocText = vi.hoisted(() => "Program Duration: 5 years\nTotal Semesters: 10\nTotal Credit Hours: 200");

vi.mock("word-extractor", () => ({
  default: class {
    async extract() {
      return { getBody: () => legacyDocText };
    }
  },
}));

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function makeDocx(lines: string[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?>
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    </Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
    </Relationships>`);
  const paragraphs = lines.map(line => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`).join("");
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>${paragraphs}<w:sectPr/></w:body>
    </w:document>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

function curriculum(overrides: Partial<CurriculumDiscipline> = {}): CurriculumDiscipline {
  return {
    id: "curr_test_discipline",
    name: "Test Discipline",
    revision_year: 2025,
    degree_levels: ["BS"],
    curriculum_url: "https://www.hec.gov.pk/curriculum.docx",
    draft: false,
    trust: {
      source_url: "https://www.hec.gov.pk/curriculum-list",
      source_title: "HEC Revised Curriculum",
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

function docxFetcher(buffer: Buffer, status = 200): Fetcher {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
    return new Response(new Uint8Array(buffer), {
      status,
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    });
  });
}

describe("document format extraction", () => {
  it("extracts the PDF fixture and dispatches legacy DOC text", async () => {
    const pdf = Buffer.from(readFileSync(new URL("./__fixtures__/university-admissions.pdf", import.meta.url)));
    await expect(extractDocumentText(pdf, "pdf")).resolves.toContain("BS Data Science");
    await expect(extractDocumentText(Buffer.from("fixture"), "doc")).resolves.toContain("Total Semesters: 10");
  });
});

describe("curriculum text parsing", () => {
  it("prefers explicit HEC totals over derived table values", () => {
    const parsed = parseCurriculumText([
      "Program Duration: 4 years",
      "Total Semesters: 8",
      "Total Courses: 42",
      "Total Credit Hours: 132",
      "Semester 1",
      "CS-101  Introduction to Computing  3",
      "MATH-101  Mathematics  3",
    ].join("\n"));

    expect(parsed).toMatchObject({
      duration_years: 4,
      semester_count: 8,
      course_count: 42,
      total_credit_hours: 132,
      academic_system: "semester",
    });
    expect(parsed.semesters).toEqual([]);
    expect(parsed.counting_method).toContain("explicit total stated by HEC");
  });

  it("counts unique course-code rows only under semester headings and sums complete credits", () => {
    const parsed = parseCurriculumText([
      "CS-999 Unheaded Course 3",
      "Semester 1",
      "CS-101  Introduction to Computing  3  Core",
      "CS-101  Introduction to Computing  3  Core",
      "MATH-101  Mathematics  3",
      "Semester Credit Hours: 6",
      "Semester 2",
      "CS-201  Data Structures  4",
      "HU-101  Humanities  2",
    ].join("\n"));

    expect(parsed.course_count).toBe(4);
    expect(parsed.total_credit_hours).toBe(12);
    expect(parsed.semester_count).toBe(2);
    expect(parsed.semesters[0].total_credit_hours).toBe(6);
    expect(parsed.semesters[1].courses).toHaveLength(2);
    expect(parsed.counting_method).toContain("unique course-code rows");
  });

  it("does not invent course totals, semesters, or credits from unlabeled rows", () => {
    const parsed = parseCurriculumText([
      "Four-year degree curriculum",
      "CS-101  Introduction to Computing  3",
      "MATH-101  Mathematics  3",
    ].join("\n"));

    expect(parsed.course_count).toBeNull();
    expect(parsed.semester_count).toBeNull();
    expect(parsed.total_credit_hours).toBeNull();
    expect(parsed.semesters).toEqual([]);
  });

  it("keeps explicit totals but suppresses derived facts from a partial semester scheme", () => {
    const parsed = parseCurriculumText([
      "Total Semesters: 8",
      "Semester 1",
      "CS-101  Introduction to Computing  3",
    ].join("\n"));

    expect(parsed.semester_count).toBe(8);
    expect(parsed.course_count).toBeNull();
    expect(parsed.total_credit_hours).toBeNull();
    expect(parsed.semesters).toEqual([]);
  });

  it("rejects combined semester headings and semiconductor false positives", () => {
    const combined = parseCurriculumText([
      "Semester 5, 6, 7 & 8 56-60",
      "AEE 501  Communication and Leadership Skills",
    ].join("\n"));
    const semiconductor = parseCurriculumText([
      "Semi-conductor Diodes: Conduction in Solids",
      "ET-3103  Project  3",
    ].join("\n"));

    for (const parsed of [combined, semiconductor]) {
      expect(parsed.semester_count).toBeNull();
      expect(parsed.course_count).toBeNull();
      expect(parsed.total_credit_hours).toBeNull();
      expect(parsed.semesters).toEqual([]);
    }
  });

  it("does not publish semester-specific course or credit totals as degree totals", () => {
    const parsed = parseCurriculumText([
      "Semester 1",
      "Total Courses: 6",
      "Total Credit Hours: 18",
      "CS-101  Introduction to Computing  3",
    ].join("\n"));

    expect(parsed.course_count).toBeNull();
    expect(parsed.total_credit_hours).toBeNull();
    expect(parsed.semesters).toEqual([]);
  });

  it("parses compact and three-line course rows with missing credits left null", () => {
    const parsed = parseCurriculumText([
      "Semester I",
      "CS-101 Introduction to Programming 3",
      "MATH-101",
      "Calculus",
      "Semester II",
      "ENG-101",
      "English Composition",
    ].join("\n"));

    expect(parsed.semesters[0].courses[0]).toMatchObject({ code: "CS-101", credit_hours: 3 });
    expect(parsed.semesters[0].courses[1]).toMatchObject({ code: "MATH-101", title: "Calculus", credit_hours: null });
    expect(parsed.total_credit_hours).toBeNull();
  });

  it("parses ordinal semester headings and credit distributions like 3(2-1) and 2+1", () => {
    const parsed = parseCurriculumText([
      "1st Semester",
      "CS-101  Programming Fundamentals  4(3-1)  Core",
      "MATH-101  Calculus and Analytical Geometry  3(3-0)",
      "2nd Semester",
      "CS-102  Object Oriented Programming  3 (2-1)",
      "EE-101  Basic Electronics  2+1",
    ].join("\n"));

    expect(parsed.semester_count).toBe(2);
    expect(parsed.course_count).toBe(4);
    expect(parsed.total_credit_hours).toBe(13);
    expect(parsed.semesters).toHaveLength(2);
    expect(parsed.semesters[0].courses[0]).toMatchObject({ code: "CS-101", credit_hours: 4, course_type: "Core" });
    expect(parsed.semesters[0].courses[1]).toMatchObject({ code: "MATH-101", credit_hours: 3 });
    expect(parsed.semesters[1].courses[0]).toMatchObject({ code: "CS-102", credit_hours: 3 });
    expect(parsed.semesters[1].courses[1]).toMatchObject({ code: "EE-101", credit_hours: 3 });
  });
});

describe("official curriculum document enrichment", () => {
  it("extracts verified DOCX facts with provenance and keeps draft labels", async () => {
    const buffer = await makeDocx([
      "Program Duration: 4 years",
      "Total Semesters: 2",
      "Semester 1",
      "CS-101  Introduction to Computing  3",
      "Semester 2",
      "CS-102  Data Structures  3",
    ]);
    const result = await enrichCurriculumDetails([curriculum({ draft: true })], [], {
      fetcher: docxFetcher(buffer),
      now: () => NOW,
      requestDelayMs: 0,
    });

    expect(result.details).toHaveLength(1);
    expect(result.details[0]).toMatchObject({
      discipline_id: "curr_test_discipline",
      degree_level: "BS",
      duration_years: 4,
      semester_count: 2,
      course_count: 2,
      total_credit_hours: 6,
      extraction_status: "extracted",
      draft: true,
      trust: {
        source_url: "https://www.hec.gov.pk/curriculum.docx",
        status: "VERIFIED",
        verified_by: "official-source-pipeline",
      },
    });
    expect(result.details[0].trust.snapshot_ref).toMatch(/^[a-f0-9]{64}$/);
    expect(result.runs[0].status).toBe("success");
  });

  it("separates clearly identified BS and MS structures", async () => {
    const buffer = await makeDocx([
      "BS Program Curriculum",
      "Program Duration: 4 years",
      "Total Semesters: 8",
      "BS-101  BS Core  3",
      "MS Program Curriculum",
      "Program Duration: 2 years",
      "Total Semesters: 4",
      "MS-501  MS Core  6",
    ]);
    const result = await enrichCurriculumDetails([curriculum({ degree_levels: ["BS", "MS"] })], [], {
      fetcher: docxFetcher(buffer),
      now: () => NOW,
      requestDelayMs: 0,
    });

    expect(result.details.map(detail => [detail.degree_level, detail.duration_years, detail.semester_count])).toEqual([
      ["BS", 4, 8],
      ["MS", 2, 4],
    ]);
  });

  it("consolidates repeated level headings and normalizes PhD variants", async () => {
    const buffer = await makeDocx([
      "BS Program Curriculum",
      "Program Duration: 4 years",
      "Total Semesters: 8",
      "BS Program Curriculum",
      "Semester 1",
      "BS-101  BS Core  3",
      "MPhil Program Curriculum",
      "Program Duration: 2 years",
      "Total Semesters: 4",
      "MPhil Program Curriculum",
      "MPhil-501  MPhil Core  6",
      "Ph.D Program Curriculum",
      "Program Duration: 3 years",
      "PhD Program Curriculum",
      "Total Semesters: 6",
    ]);
    const result = await enrichCurriculumDetails([curriculum({ degree_levels: ["BS", "MPhil", "PhD"] })], [], {
      fetcher: docxFetcher(buffer),
      now: () => NOW,
      requestDelayMs: 0,
    });

    expect(result.details.map(detail => [detail.degree_level, detail.duration_years, detail.semester_count])).toEqual([
      ["BS", 4, 8],
      ["MPhil", 2, 4],
      ["PhD", 3, 6],
    ]);
    expect(new Set(result.details.map(detail => detail.id)).size).toBe(result.details.length);
  });

  it("marks unsupported links without fetching and unreadable documents as failed", async () => {
    const unsupportedFetcher = vi.fn<Fetcher>();
    const unsupported = await enrichCurriculumDetails([
      curriculum({ curriculum_url: "https://www.hec.gov.pk/curriculum-page" }),
    ], [], { fetcher: unsupportedFetcher, now: () => NOW });
    expect(unsupported.details[0].extraction_status).toBe("unsupported");
    expect(unsupportedFetcher).not.toHaveBeenCalled();

    const failedFetcher = docxFetcher(Buffer.from("not a docx"), 200);
    const failed = await enrichCurriculumDetails([curriculum()], [], {
      fetcher: failedFetcher,
      now: () => NOW,
      requestDelayMs: 0,
    });
    expect(failed.details[0].extraction_status).toBe("failed");
    expect(failed.details[0].trust.status).toBe("UNVERIFIED");
    expect(failed.runs[0].status).toBe("failed");
  });

  it("preserves a prior verified breakdown when a later document check fails", async () => {
    const buffer = await makeDocx(["Total Courses: 12", "Total Credit Hours: 36"]);
    const first = await enrichCurriculumDetails([curriculum()], [], {
      fetcher: docxFetcher(buffer),
      now: () => NOW,
      requestDelayMs: 0,
    });
    const second = await enrichCurriculumDetails([curriculum()], first.details as CurriculumDetail[], {
      fetcher: docxFetcher(buffer, 503),
      now: () => NOW,
      force: true,
      requestDelayMs: 0,
    });

    expect(second.details).toEqual(first.details);
    expect(second.warnings[0]).toContain("previous verified breakdown was preserved");
  });
});
