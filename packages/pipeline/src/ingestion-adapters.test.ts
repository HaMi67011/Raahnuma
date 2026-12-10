import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SourceRegistryEntrySchema, type CurriculumDiscipline, type SourceRegistryEntry } from "@raahnuma/schema";
import { looksLikeProgramName, normalizeProgramName, resolveDegreeId } from "./aliases";
import { adaptHecCurricula } from "./adapters/hec-curricula";
import { adaptHecUniversities } from "./adapters/hec-universities";
import { adaptUniversityAdmissions } from "./adapters/university-admissions";
import { loadCurriculumAliases, resolveDisciplineId } from "./curriculum-identity";
import { extractPdfText, hashContent, redactPii, sanitizeHtml } from "./normalization";
import { inferCycle, inferExplicitCycle, parseClosingMerits, parseDates } from "./parsers";
import type { AdapterContext } from "./types";

const RETRIEVED_AT = "2026-11-25T12:00:00.000Z";
const CONTENT_HASH = "a".repeat(64);
const curriculumAliases = loadCurriculumAliases(fileURLToPath(new URL("../../../data/curriculum-aliases.json", import.meta.url)));
const internationalRelations: CurriculumDiscipline = {
  id: "curr_international_relations",
  name: "International Relations",
  revision_year: 2025,
  degree_levels: ["BS"],
  curriculum_url: "https://www.hec.gov.pk/international-relations.pdf",
  draft: false,
  canonical_key: "international_relations",
  aliases: ["International Relation", "International Relations"],
  trust: {
    source_url: "https://www.hec.gov.pk/curriculum-list",
    source_title: "HEC Revised Curriculum",
    last_verified: RETRIEVED_AT,
    retrieved_on: RETRIEVED_AT,
    verified_by: "official-source-pipeline",
    status: "VERIFIED",
    confidence: "high",
    snapshot_ref: CONTENT_HASH,
  },
};
const computerScience: CurriculumDiscipline = {
  ...internationalRelations,
  id: "curr_computer_science",
  name: "Computer Science",
  curriculum_url: "https://www.hec.gov.pk/computer-science.pdf",
  canonical_key: "computer_science",
  aliases: ["Computer Science"],
};
const businessAdministration: CurriculumDiscipline = {
  ...internationalRelations,
  id: "curr_business_administration",
  name: "Business Administration",
  curriculum_url: "https://www.hec.gov.pk/business-administration.pdf",
  canonical_key: "business_administration",
  aliases: ["Business Administration", "BBA"],
};

function fixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
}

function makeSource(overrides: Partial<SourceRegistryEntry> = {}): SourceRegistryEntry {
  return SourceRegistryEntrySchema.parse({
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
  });
}

const aliases = new Map<string, string>([
  ["bs computer science", "bs_computer_science"],
  ["computer science", "bs_computer_science"],
  ["bs software engineering", "bs_software_engineering"],
  ["software engineering", "bs_software_engineering"],
  ["bs data science", "bs_data_science"],
  ["data science", "bs_data_science"],
  ["bs cyber security", "bs_cybersecurity"],
  ["cyber security", "bs_cybersecurity"],
]);

function makeContext(
  source: SourceRegistryEntry,
  html: string | null,
  text = html ? sanitizeHtml(html, source.selectors.content).text : ""
): AdapterContext {
  return {
    source,
    html,
    text,
    retrievedAt: RETRIEVED_AT,
    contentHash: CONTENT_HASH,
    aliases,
  };
}

describe("HEC catalog adapters", () => {
  it("parses recognized universities from lowercase Cheerio metadata attributes", () => {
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
    const html = fixture("hec-universities.html");
    const result = adaptHecUniversities(makeContext(source, html));

    expect(result.universities.map(university => university.id)).toEqual(["nust", "fast_nu", "uet_lahore"]);
    expect(result.universities.every(university => university.hec_recognized)).toBe(true);
    expect(result.universities[0]).toMatchObject({
      name: "National University of Sciences & Technology",
      province: "Islamabad Capital Territory",
      city: "Islamabad",
      sector: "public",
      trust: {
        source_url: source.url,
        verified_by: "official-source-pipeline",
        status: "VERIFIED",
        snapshot_ref: CONTENT_HASH,
      },
    });
    expect(result.warnings).toContain("Skipped an incomplete HEC university row: Incomplete University");
  });

  it("keeps the newest curriculum revision, explicit levels, and draft status", () => {
    const source = makeSource({
      id: "hec-curricula",
      name: "HEC Revised Curriculum",
      url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Pages/default.aspx",
      source_type: "hec_curricula",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: ".ms-rte-layoutszone-inner, body" },
    });
    const result = adaptHecCurricula(makeContext(source, fixture("hec-curricula.html")));
    const fineArts = result.curriculumDisciplines.find(record => record.name === "Fine Arts");
    const agriculturalEngineering = result.curriculumDisciplines.find(record => record.name === "Agricultural Engineering");

    expect(result.curriculumDisciplines.filter(record => record.name === "Fine Arts")).toHaveLength(1);
    expect(fineArts).toMatchObject({
      revision_year: 2024,
      degree_levels: ["AD", "BFA", "MFA"],
      draft: false,
    });
    expect(fineArts?.curriculum_url).toContain("2024-25/Fine-Arts.pdf");
    expect(result.curriculumDisciplines.find(record => record.name === "Nursing")?.degree_levels).toEqual(["BSN", "MSN"]);
    expect(agriculturalEngineering?.draft).toBe(true);
    expect(result.curriculumDisciplines.some(record => record.name === "Unofficial Discipline")).toBe(false);
    expect(result.warnings).toContain("Duplicate curriculum names were consolidated to their newest revision");
    expect(result.warnings).toContain("Skipped a non-official curriculum link for Unofficial Discipline");
  });

  it("recognizes parenthesized draft filenames and normalizes punctuated degree levels", () => {
    const source = makeSource({
      id: "hec-curricula",
      name: "HEC Revised Curriculum",
      url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Pages/default.aspx",
      source_type: "hec_curricula",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: ".ms-rte-layoutszone-inner, body" },
    });
    const html = `<main class="ms-rte-layoutszone-inner"><h2>CURRICULA REVISED IN 2025-26</h2><table>
      <tr><td><a href="/english/services/universities/RevisedCurricula/Documents/Fine%20Arts%20(Draft).pdf">Fine Arts (MPhil, M.Arch, Pharm.D)</a></td></tr>
      <tr><td><a href="/english/services/universities/RevisedCurricula/Documents/Law.pdf">Law (L.L.B)</a></td></tr>
    </table></main>`;
    const result = adaptHecCurricula(makeContext(source, html));

    expect(result.curriculumDisciplines.find(record => record.name === "Fine Arts")).toMatchObject({
      draft: true,
      degree_levels: ["MPhil", "M.Arch", "Pharm.D"],
    });
    expect(result.curriculumDisciplines.find(record => record.name === "Law")?.degree_levels).toEqual(["LLB"]);
  });

  it("keeps English and abbreviated L.L.M. curriculum disciplines", () => {
    const source = makeSource({
      id: "hec-curricula",
      name: "HEC Revised Curriculum",
      url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Pages/default.aspx",
      source_type: "hec_curricula",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: "main, body" },
    });
    const html = `<main>
      <a href="/english">English</a>
      <h2>CURRICULA REVISED IN 2024-25</h2>
      <table>
        <tr><td><a href="/Documents/English.pdf">English</a></td></tr>
        <tr><td><a href="/Documents/LLM.pdf">L.L.M.</a></td></tr>
      </table>
    </main>`;
    const result = adaptHecCurricula(makeContext(source, html));

    expect(result.curriculumDisciplines.map(record => record.name)).toEqual(["English", "L.L.M."]);
    expect(result.curriculumDisciplines.every(record => record.revision_year === 2024)).toBe(true);
  });

  it("applies final-over-draft and explicit-level tie breakers to exact duplicate names", () => {
    const source = makeSource({
      id: "hec-curricula",
      name: "HEC Revised Curriculum",
      url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Pages/default.aspx",
      source_type: "hec_curricula",
      university_id: null,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: ".ms-rte-layoutszone-inner, body" },
    });
    const html = `<main class="ms-rte-layoutszone-inner"><h2>CURRICULA REVISED IN 2025-26</h2><table>
      <tr><td><a href="/english/services/universities/RevisedCurricula/Documents/Fine-Arts%20(Draft).pdf">Fine Arts (MPhil)</a></td></tr>
      <tr><td><a href="/english/services/universities/RevisedCurricula/Documents/Fine-Arts.pdf">Fine Arts</a></td></tr>
      <tr><td><a href="/english/services/universities/RevisedCurricula/Documents/Fine-Arts-Levels.pdf">Fine Arts (BFA)</a></td></tr>
    </table></main>`;
    const result = adaptHecCurricula(makeContext(source, html));

    expect(result.curriculumDisciplines).toHaveLength(1);
    expect(result.curriculumDisciplines[0]).toMatchObject({
      name: "Fine Arts",
      draft: false,
      degree_levels: ["BFA"],
      curriculum_url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Documents/Fine-Arts-Levels.pdf",
    });
  });
});

describe("university admissions adapter", () => {
  it("publishes only mapped programs, official deadlines, and fully contextual cutoffs", () => {
    const result = adaptUniversityAdmissions(makeContext(makeSource(), fixture("university-admissions.html")));
    const computerScience = result.programOfferings.find(program => program.degree_id === "bs_computer_science");

    expect(result.programOfferings.map(program => program.degree_id)).toEqual(["bs_computer_science", "bs_software_engineering"]);
    expect(computerScience).toMatchObject({
      university_id: "uet_lahore",
      raw_program_name: "BS Computer Science",
      admissions_status: "open",
      recognition_status: "unknown",
      credit_hours: null,
      duration_years: null,
    });
    expect(result.deadlines).toHaveLength(2);
    expect(result.deadlines.find(deadline => deadline.program_id === computerScience?.id)).toMatchObject({
      type: "application_close",
      date: "2026-11-18T19:00:00.000Z",
      timezone: "Asia/Karachi",
      certainty: "official",
    });
    expect(result.meritRecords).toHaveLength(1);
    expect(result.meritRecords[0]).toMatchObject({
      program_id: computerScience?.id,
      cycle_label: "Fall 2026",
      list_round: "Merit List 1",
      seat_type: "Open Merit",
      closing_aggregate: 82.5,
      scale_max: 100,
      source_url: "https://admission.uet.edu.pk/program/1",
    });
    expect(result.unmappedPrograms).toHaveLength(1);
    expect(result.unmappedPrograms[0]).toMatchObject({
      raw_name: "Bachelor of Fine Arts",
      university_id: "uet_lahore",
      status: "pending",
      trust: { status: "NEEDS_REVIEW" },
    });
    expect(result.warnings.some(warning => warning.includes("Cutoff skipped for BS Software Engineering"))).toBe(true);
  });

  it("maps canonical disciplines and publishes only explicit duration, credits, and exam pattern", () => {
    const html = `<main><section class="program-card">
      <h2><a href="/program/international-relations">BS International Relations</a></h2>
      <p>Program Duration: 4 years. Total Credit Hours: 130.</p>
      <p>Semester-based system. Assessment includes mid-term examination, assignments, and final examination.</p>
    </section></main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource(), html),
      curriculumAliases,
      curriculumDisciplines: [internationalRelations],
    });
    const offering = result.programOfferings[0];

    expect(offering).toMatchObject({
      degree_id: null,
      discipline_id: "curr_international_relations",
      duration_years: 4,
      credit_hours: 130,
      academic_system: "semester",
      exam_pattern_source_url: "https://admission.uet.edu.pk/program/1",
      exam_pattern_last_verified: RETRIEVED_AT,
    });
    expect(offering.exam_components?.join(" ")).toContain("mid-term examination");
  });

  it("maps canonical discipline names in text-only official documents", () => {
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({ content_type: "pdf" }), null, "International Relations Duration: 4 years 124 credit hours"),
      curriculumAliases,
      curriculumDisciplines: [internationalRelations],
    });

    expect(result.programOfferings[0]).toMatchObject({
      degree_id: null,
      discipline_id: "curr_international_relations",
      raw_program_name: "International Relations",
      duration_years: 4,
      credit_hours: 124,
    });
  });

  it("extracts a PDF fixture and separates program names from deadline context", async () => {
    const source = makeSource({ content_type: "pdf" });
    const pdf = readFileSync(new URL("./__fixtures__/university-admissions.pdf", import.meta.url));
    const text = await extractPdfText(pdf);
    expect(text).toContain("BS Data Science Application closing date: 19 Nov 2026 11:59 pm");
    expect(text).toContain("BS Cyber Security Closing merit: 85/100");

    const result = adaptUniversityAdmissions(makeContext(source, null, text));
    const dataScience = result.programOfferings.find(program => program.degree_id === "bs_data_science");

    expect(dataScience?.raw_program_name).toBe("BS Data Science");
    expect(result.deadlines).toHaveLength(1);
    expect(result.deadlines[0]).toMatchObject({
      program_id: dataScience?.id,
      cycle_label: "Fall 2026",
      date: "2026-11-19T18:59:00.000Z",
      timezone: "Asia/Karachi",
    });
    expect(result.unmappedPrograms[0].raw_name).toBe("Bachelor of Business Information Technology");
    expect(result.meritRecords).toHaveLength(0);
    expect(result.warnings.some(warning => warning.includes("Cutoff skipped for BS Cyber Security"))).toBe(true);
  });

  it("keeps Spring 2027 cycle labels when application dates occur in 2026", () => {
    const html = `<main>
      <h1>Undergraduate Admissions Spring 2027 – Non-ECAT Based Programs</h1>
      <p>Business Information Technology – Main Campus (LHR)</p>
      <p>Business Administration – Main Campus (LHR)</p>
      <p>FinTech – New Campus (KSK)</p>
      <p>Application Fee: Rs. 3,000/- per program.</p>
      <h2>Important Dates</h2>
      <table>
        <tr><td>Online Applications Open</td><td>Monday, November 16, 2026</td></tr>
        <tr><td>Last Date for Submission of Applications</td><td>Monday, December 21, 2026, up to 12:00 midnight</td></tr>
        <tr><td>Display of First Merit List</td><td>Monday, January 12, 2027</td></tr>
        <tr><td>Commencement of Classes</td><td>Monday, February 01, 2027</td></tr>
      </table>
    </main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({ url: "https://admission.uet.edu.pk/news/91" }), html),
      curriculumAliases,
      curriculumDisciplines: [businessAdministration],
    });
    const offering = result.programOfferings.find(program => program.discipline_id === "curr_business_administration");

    expect(offering?.degree_id).toBeNull();
    expect(offering?.fees).toEqual([
      { label: "Application Fee", amount: 3_000, currency: "PKR", frequency: "one_time", source_url: "https://admission.uet.edu.pk/news/91", last_verified: RETRIEVED_AT },
    ]);
    expect(result.deadlines.filter(deadline => deadline.program_id === offering?.id)).toEqual([
      expect.objectContaining({ type: "application_open", cycle_label: "Spring 2027", date: "2026-11-15T19:00:00.000Z" }),
      expect.objectContaining({ type: "application_close", cycle_label: "Spring 2027", date: "2026-12-20T19:00:00.000Z" }),
      expect.objectContaining({ type: "merit_list", cycle_label: "Spring 2027", date: "2027-01-11T19:00:00.000Z" }),
      expect.objectContaining({ type: "classes_start", cycle_label: "Spring 2027", date: "2027-01-31T19:00:00.000Z" }),
    ]);
    expect(result.deadlines.every(deadline => deadline.certainty === "official")).toBe(true);
  });

  it("extracts UET programs, dates, and fees from plain-text news content", () => {
    const existing = adaptUniversityAdmissions({
      ...makeContext(makeSource({ url: "https://admission.uet.edu.pk/program/1" }), "<main><p>Bachelor of Business Administration</p></main>"),
      curriculumAliases,
      curriculumDisciplines: [businessAdministration],
    }).programOfferings;
    const html = `<main>
      <p>The University of Engineering and Technology (UET), Lahore, is inviting applications for Undergraduate Admissions Spring 2027 in Non-ECAT Based Programs.</p>
      <div class="news-content">
        UNDERGRADUATE ADMISSIONS SPRING 2027 – NON-ECAT BASED PROGRAMS

        Business Information Technology – Main Campus (LHR)

        Business Administration – Main Campus (LHR)

        FinTech – New Campus (KSK)

        Application Fee: Rs. 3,000/- per program.

        Important Dates:

        Online Applications Open: Monday, November 16, 2026

        Last Date for Submission of Applications: Monday, December 21, 2026, up to 12:00 midnight

        Display of First Merit List: Monday, January 12, 2027

        Commencement of Classes: Monday, February 01, 2027
      </div>
    </main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({
        url: "https://admission.uet.edu.pk/news/91",
        selectors: {
          content: "main, .container, body",
          program_links: "a[href]",
          deadline_rows: "table tr, p, .program-application-deadline, .news-content",
        },
      }), html),
      curriculumAliases,
      curriculumDisciplines: [businessAdministration],
      existingPrograms: existing,
    });
    const offering = result.programOfferings.find(program => program.discipline_id === "curr_business_administration");

    expect(result.programOfferings).toHaveLength(1);
    expect(offering).toMatchObject({
      id: existing[0].id,
      degree_id: null,
      discipline_id: "curr_business_administration",
      raw_program_name: "Business Administration",
      fees: [
        { label: "Application Fee", amount: 3_000, currency: "PKR", frequency: "one_time", source_url: "https://admission.uet.edu.pk/news/91", last_verified: RETRIEVED_AT },
      ],
    });
    expect(result.deadlines.filter(deadline => deadline.program_id === offering?.id)).toEqual([
      expect.objectContaining({ type: "application_open", cycle_label: "Spring 2027", date: "2026-11-15T19:00:00.000Z" }),
      expect.objectContaining({ type: "application_close", cycle_label: "Spring 2027", date: "2026-12-20T19:00:00.000Z" }),
      expect.objectContaining({ type: "merit_list", cycle_label: "Spring 2027", date: "2027-01-11T19:00:00.000Z" }),
      expect.objectContaining({ type: "classes_start", cycle_label: "Spring 2027", date: "2027-01-31T19:00:00.000Z" }),
    ]);
  });

  it("associates official university-wide undergraduate dates only with verified undergraduate offerings", () => {
    const programSource = makeSource({
      id: "nust-programs",
      url: "https://nust.edu.pk/admissions/undergraduates/",
      university_id: "nust",
      allowed_hosts: ["nust.edu.pk"],
    });
    const existing = adaptUniversityAdmissions({
      ...makeContext(programSource, "<main><p>BS Computer Science</p><p>MS Computer Science</p></main>"),
      curriculumAliases,
      curriculumDisciplines: [computerScience],
    }).programOfferings;
    const html = `<main>
      <h1>Undergraduate Admission 2027</h1>
      <div class="card"><h2>NUST Entry Test (Series-1) Application Form</h2><p>Last Date: 19 Nov 2026</p></div>
      <div class="card"><h2>ACT/SAT Basis Application Form</h2><p>Last Date: 25 Jul 2027</p></div>
      <div class="card"><h2>ACT/SAT Basis Admissions Fall 2027</h2><p>Registration will start from 20-Apr-2027</p></div>
    </main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({
        id: "nust-admissions",
        url: "https://ugadmissions.nust.edu.pk/",
        university_id: "nust",
        allowed_hosts: ["nust.edu.pk"],
      }), html),
      existingPrograms: existing,
    });
    const undergraduate = existing.find(program => program.degree_id === "bs_computer_science");
    const postgraduate = existing.find(program => program.raw_program_name === "MS Computer Science");

    expect(result.deadlines).toHaveLength(3);
    expect(result.deadlines.every(deadline => deadline.program_id === undergraduate?.id)).toBe(true);
    expect(result.deadlines.some(deadline => deadline.program_id === postgraduate?.id)).toBe(false);
    expect(result.deadlines).toEqual([
      expect.objectContaining({ type: "test_registration_close", cycle_label: "2027", date: "2026-11-18T19:00:00.000Z" }),
      expect.objectContaining({ type: "application_close", cycle_label: "2027", date: "2027-07-24T19:00:00.000Z" }),
      expect.objectContaining({ type: "application_open", cycle_label: "Fall 2027", date: "2027-04-19T19:00:00.000Z" }),
    ]);
  });

  it("reads NUST dates from configured nested rows when the page has no h1", () => {
    const existing = adaptUniversityAdmissions(makeContext(makeSource({
      id: "nust-programs",
      url: "https://nust.edu.pk/admissions/undergraduates/",
      university_id: "nust",
      allowed_hosts: ["nust.edu.pk"],
    }), "<main><p>BS Computer Science</p><p>MS Computer Science</p></main>")).programOfferings;
    const html = `<body>
      <div id="tophead">Undergraduate Admission 2027 NUST Home</div>
      <table><tr><td>
        <div class="body-NewReg-NET-closed">NUST Entry Test (Series-1) Application Form Last Date: 19 Nov 2026</div>
        <div class="body-NewReg-SAT-closed">ACT/SAT Basis Application Form Last Date: 25 Jul 2027</div>
        <div class="body-login-sat">Registration for ACT/SAT Basis Admissions Fall 2027 session will start from 20-Apr-2027</div>
        <div class="tentative-test-schedule">Tentative NET Series-1 Test Date: 30 Nov 2026</div>
      </td></tr></table>
    </body>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({
        id: "nust-admissions",
        url: "https://ugadmissions.nust.edu.pk/",
        university_id: "nust",
        allowed_hosts: ["nust.edu.pk"],
        selectors: {
          content: "main, .container, body",
          program_links: "a[href]",
          page_heading: "#tophead",
          deadline_rows: ".body-NewReg-NET-closed, .body-NewReg-SAT-closed, .body-login-sat",
        },
      }), html),
      existingPrograms: existing,
    });
    const undergraduate = existing.find(program => program.degree_id === "bs_computer_science");

    expect(result.deadlines).toHaveLength(3);
    expect(result.deadlines.every(deadline => deadline.program_id === undergraduate?.id)).toBe(true);
    expect(result.deadlines.map(deadline => [deadline.type, deadline.date])).toEqual([
      ["test_registration_close", "2026-11-18T19:00:00.000Z"],
      ["application_close", "2027-07-24T19:00:00.000Z"],
      ["application_open", "2027-04-19T19:00:00.000Z"],
    ]);
  });

  it("reuses an existing canonical offering for a degree-prefix alias", () => {
    const existing = adaptUniversityAdmissions({
      ...makeContext(makeSource({ url: "https://admission.uet.edu.pk/program/1" }), "<main><p>Bachelor of Business Administration</p></main>"),
      curriculumAliases,
      curriculumDisciplines: [businessAdministration],
    }).programOfferings;
    const html = `<main>
      <h1>Undergraduate Admissions Spring 2027 – Non-ECAT Based Programs</h1>
      <p>Business Administration – Main Campus (LHR)</p>
      <p>Last Date for Submission of Applications: Monday, December 21, 2026</p>
    </main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({ url: "https://admission.uet.edu.pk/news/91" }), html),
      curriculumAliases,
      curriculumDisciplines: [businessAdministration],
      existingPrograms: existing,
    });

    expect(result.programOfferings).toHaveLength(1);
    expect(result.programOfferings[0].id).toBe(existing[0].id);
    expect(result.deadlines).toHaveLength(1);
    expect(result.deadlines[0].program_id).toBe(existing[0].id);
  });

  it("rejects a tentative yearless schedule before publishing any dates", () => {
    const existing = adaptUniversityAdmissions(makeContext(makeSource({
      id: "fast-programs",
      url: "https://www.nu.edu.pk/Admissions/ProgramOffered",
      university_id: "fast_nu",
      allowed_hosts: ["nu.edu.pk"],
    }), "<main><p>BS Computer Science</p></main>")).programOfferings;
    const html = `<main>
      <h1>Tentative Admission Schedule 2026</h1>
      <table><tr><th>Activity</th><th>Undergraduate Programs</th></tr>
        <tr><td>Admission Application Submission</td><td>May 20 (Wed) - Jun 30 (Tue)</td></tr>
      </table>
    </main>`;
    const result = adaptUniversityAdmissions({
      ...makeContext(makeSource({
        id: "fast-schedule",
        url: "https://nu.edu.pk/admissions/schedule",
        university_id: "fast_nu",
        allowed_hosts: ["nu.edu.pk"],
      }), html),
      existingPrograms: existing,
    });

    expect(result.deadlines).toEqual([]);
  });

  it("does not publish tentative dates or ambiguous multi-program blocks", () => {
    const html = `
      <main>
        <h1>Fall 2026 Admissions</h1>
        <div class="program-card">
          <a href="/bs-cs">BS Computer Science</a>
          <a href="/bs-se">BS Software Engineering</a>
          <p>Tentative application closing date: 19 Nov 2026</p>
        </div>
        <div class="program-card">
          <a href="/bs-ds">BS Data Science</a>
          <p>Expected application closing date: 20 Nov 2026</p>
        </div>
      </main>`;
    const result = adaptUniversityAdmissions(makeContext(makeSource(), html));

    expect(result.programOfferings).toHaveLength(3);
    expect(result.deadlines).toHaveLength(0);
    expect(result.warnings.some(warning => warning.includes("multiple programs"))).toBe(true);
  });
});

describe("strict parsing and privacy helpers", () => {
  it("normalizes supported date forms to Asia/Karachi and rejects invalid dates", () => {
    expect(parseDates("Application closes 19 Nov 2026")[0]).toMatchObject({
      iso: "2026-11-18T19:00:00.000Z",
      dateOnly: true,
      rangeEnd: null,
    });
    expect(parseDates("Applications are open from 4 Oct - 19 Nov 2026")[0]).toMatchObject({
      iso: "2026-10-03T19:00:00.000Z",
      rangeEnd: "2026-11-18T19:00:00.000Z",
    });
    expect(parseDates("Deadline: November 19, 2026, 11:59 PM")[0]).toMatchObject({
      iso: "2026-11-19T18:59:00.000Z",
      dateOnly: false,
    });
    expect(parseDates("Deadline: 19 Nov 2026 at 11:59 pm")[0]).toMatchObject({
      iso: "2026-11-19T18:59:00.000Z",
      dateOnly: false,
    });
    expect(parseDates("Deadline: 2026-11-19T23:00:00+05:00")[0].iso).toBe("2026-11-19T18:00:00.000Z");
    expect(parseDates("Registration starts 20-Apr-2027")[0].iso).toBe("2027-04-19T19:00:00.000Z");
    expect(parseDates("Last date: 21/12/2026")[0].iso).toBe("2026-12-20T19:00:00.000Z");
    expect(parseDates("May 20 (Wed) - Jun 30 (Tue)", 2026)[0]).toMatchObject({
      iso: "2026-05-19T19:00:00.000Z",
      rangeEnd: "2026-06-29T19:00:00.000Z",
    });
    expect(parseDates("Invalid dates: 31 Feb 2026 and 2026-02-30")).toEqual([]);
  });

  it("requires a cutoff value and explicit scale", () => {
    expect(parseClosingMerits("Open Merit closing merit: 82.5/100")).toEqual([
      expect.objectContaining({ value: 82.5, scaleMax: 100 }),
    ]);
    expect(parseClosingMerits("Open Merit closing merit: 82.5")).toEqual([]);
    expect(parseClosingMerits("Open Merit closing merit: 110/100")).toEqual([]);
    expect(parseClosingMerits("Minimum aggregate out of 100 is 72")[0]).toMatchObject({ value: 72, scaleMax: 100 });
    expect(inferCycle("Admissions for Fall 2026 open in July 2025")).toBe("Fall 2026");
    expect(inferExplicitCycle("Updated on 27-Nov-2026. Undergraduate Admission 2027. Last date: 19 Nov 2026")).toBe("2027");
    expect(inferExplicitCycle("Undergraduate Admissions Spring 2027. Applications open November 16, 2026")).toBe("Spring 2027");
  });

  it("uses exact aliases and recognizable degree prefixes without fuzzy mapping", () => {
    expect(looksLikeProgramName("Bachelor of Business Administration")).toBe(true);
    expect(looksLikeProgramName("Fin Tech")).toBe(false);
    expect(resolveDegreeId("BSc Computer Science", aliases)).toBe("bs_computer_science");
    expect(resolveDegreeId("Computer Science", aliases)).toBe("bs_computer_science");
    expect(resolveDegreeId("Computer Engineering", aliases)).toBeNull();
    expect(resolveDegreeId("MS Computer Science", aliases)).toBeNull();
    expect(resolveDegreeId("Master of Science (Computer Science)", aliases)).toBeNull();
    expect(resolveDegreeId("MSc Data Science", aliases)).toBeNull();
    const postgraduateAliases = new Map(aliases);
    postgraduateAliases.set("ms computer science", "ms_computer_science");
    expect(resolveDegreeId("MS Computer Science", postgraduateAliases)).toBe("ms_computer_science");
    expect(resolveDisciplineId("MS International Relations", curriculumAliases, [internationalRelations])).toBe("curr_international_relations");
    expect(normalizeProgramName("B.S. Cyber Security (Honours)")).toBe("b s cyber security");
  });

  it("redacts personal identifiers before hashing or persistence", () => {
    const raw = [
      "Candidate Name: Ali Khan",
      "CNIC: 35202-1234567-1",
      "Email ali@example.com phone 0300-1234567",
      "Closing merit: 82.5/100",
    ].join("\n");
    const redacted = redactPii(raw);

    expect(redacted).not.toContain("Ali Khan");
    expect(redacted).not.toContain("35202-1234567-1");
    expect(redacted).not.toContain("ali@example.com");
    expect(redacted).not.toContain("0300-1234567");
    expect(redacted).toContain("Closing merit: 82.5/100");
    expect(hashContent(raw)).toBe(hashContent(redacted));
  });
});
