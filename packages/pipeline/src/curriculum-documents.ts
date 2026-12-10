import type {
  CurriculumDetail,
  CurriculumDiscipline,
  CurriculumSemester,
  SourceRegistryEntry,
  TrustFields,
} from "@raahnuma/schema";
import { SourceRegistryEntrySchema } from "@raahnuma/schema";
import { officialTrust, slugify } from "./trust";
import { checkSource } from "./source-check";
import type { Fetcher, SourceCheckResult } from "./types";

export interface CurriculumDocumentOptions {
  fetcher?: Fetcher;
  now?: () => Date;
  force?: boolean;
  requestDelayMs?: number;
  dataDir?: string;
}

interface ParsedCurriculum {
  duration_years: number | null;
  semester_count: number | null;
  course_count: number | null;
  total_credit_hours: number | null;
  academic_system: "semester" | "annual" | "trimester" | "unknown";
  semesters: CurriculumSemester[];
  counting_method: string | null;
}

const COURSE_CODE = /^[A-Za-z]{2,8}[\s-]?\d{3,6}[A-Za-z]?$/;
const LEVEL_HEADING = /^\s*(AD|BSN|MSN|BSc|B\.Sc|BS|B\.S|BE|B\.E|MSc|M\.Sc|MS|M\.S|MPhil|M\.Phil|MBA|Ph\.?D|Pharm\.?D|LLB|L\.L\.B|BFA|MFA)\b/i;
const SEMESTER_HEADING = /^\s*(?:(?:(?:year\s+[0-9ivx]+\s*[,:\-]?\s*)?(?:semester|sem\.?)(?:\s*[-:]\s*|\s+)([ivx]+|\d{1,2}|(?:1st|2nd|3rd|[4-9]th|10th)|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))\b)|(?:([ivx]+|\d{1,2}|(?:1st|2nd|3rd|[4-9]th|10th)|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))\s+(?:semester|sem\.?)))\b(.*)$/i;

function firstNumber(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1]);
    if (Number.isFinite(value) && value >= 0) return value;
  }
  return null;
}

const CREDIT_PATTERN = /(?:(\d{1,2})\s*\(\s*(\d+)\s*\+\s*(\d+)\s*\)|(\d+)\s*\+\s*(\d+)|(\d{1,2}(?:\.\d+)?))/;

function parseCreditHours(val: string): number | null {
  const trimmed = val.trim();
  const m = trimmed.match(CREDIT_PATTERN);
  if (!m) return null;
  if (m[1]) return Number(m[1]);
  if (m[4] && m[5]) return Number(m[4]) + Number(m[5]);
  if (m[6]) return Number(m[6]);
  return null;
}

function semesterNumber(value: string): number | null {
  const normalized = value.trim().toLowerCase();
  if (/^\d+$/.test(normalized)) return Number(normalized);
  const roman: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  if (roman[normalized]) return roman[normalized];
  const ordinals: Record<string, number> = {
    "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6, "7th": 7, "8th": 8, "9th": 9, "10th": 10,
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  };
  return ordinals[normalized] ?? null;
}

function isCombinedSemesterHeading(remainder: string): boolean {
  return /^\s*(?:[,/&-]|\b(?:and|or|to)\b)\s*(?:[ivx]+|\d{1,2}|(?:1st|2nd|3rd|[4-9]th|10th)|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))\b/i.test(remainder);
}

function normalizeLevel(value: string): string {
  const normalized = value.toLowerCase().replace(/\s+/g, "");
  if (normalized === "bs" || normalized === "b.s" || normalized === "bsc" || normalized === "b.sc") return "BS";
  if (normalized === "ms" || normalized === "m.s" || normalized === "msc" || normalized === "m.sc") return "MS";
  if (normalized === "mphil" || normalized === "m.phil") return "MPhil";
  if (normalized === "llb" || normalized === "l.l.b") return "LLB";
  if (normalized === "m.arch") return "M.Arch";
  if (normalized === "pharm.d" || normalized === "pharmd") return "Pharm.D";
  if (normalized === "phd" || normalized === "ph.d") return "PhD";
  return value.toUpperCase();
}

function hasFacts(parsed: ParsedCurriculum): boolean {
  return parsed.duration_years !== null
    || parsed.semester_count !== null
    || parsed.course_count !== null
    || parsed.total_credit_hours !== null
    || parsed.semesters.length > 0;
}

function parseCourseRow(line: string): { code: string; title: string; credit_hours: number | null; course_type: string | null } | null {
  const cells = line.split(/\t+|\s{2,}|\s*\|\s*/).map(cell => cell.trim()).filter(Boolean);
  if (cells.length >= 3) {
    const codeIndex = cells.findIndex(cell => COURSE_CODE.test(cell));
    if (codeIndex >= 0) {
      const creditIndex = cells.reduce((lastIndex, cell, index) => parseCreditHours(cell) !== null ? index : lastIndex, -1);
      if (creditIndex > codeIndex) {
        const title = cells.slice(codeIndex + 1, creditIndex).join(" ").trim();
        const courseType = cells.length > creditIndex + 1 ? cells.slice(creditIndex + 1).join(" ").trim() : null;
        if (title.length >= 2) {
          return { code: cells[codeIndex], title, credit_hours: parseCreditHours(cells[creditIndex]), course_type: courseType };
        }
      }
    }
  }

  // Check code + title + credits
  const codeFirst = line.match(/^\s*(?:(\d{1,2})\s+)?([A-Za-z]{2,8}[\s-]?[0-9xX]{3,6}[A-Za-z]?)\s+(.+?)\s+(\d{1,2}(?:\s*\([0-9\s,\-+/]+\))?|\d\s*\+\s*\d)\s*(.*)$/);
  if (codeFirst) {
    return {
      code: codeFirst[2].replace(/\s+/g, ""),
      title: codeFirst[3].trim(),
      credit_hours: parseCreditHours(codeFirst[4]),
      course_type: codeFirst[5] ? codeFirst[5].trim() : null,
    };
  }

  // HEC numbered row: "1 Programming Fundamentals 4 (3+1) Major"
  const hecNumbered = line.match(/^\s*(\d{1,2})\s+([A-Za-z0-9&/,\-\s\*\(\)–]+?)\s+(\d{1,2}(?:\s*\(\s*\d\s*\+\s*\d\s*\)|\s*\+\s*\d)?)\s*(General Education|Major|IDS[^\n]*|Capstone[^\n]*|Field[^\n]*|Certification[^\n]*|Compulsory|Elective)?\s*$/i);
  if (hecNumbered) {
    const title = hecNumbered[2].replace(/[\*\(\)]+/g, " ").trim();
    if (title.length >= 3 && !/^(?:total|credit|course|s\.?\s*no)/i.test(title)) {
      return {
        code: `HEC-${String(hecNumbered[1]).padStart(2, "0")}`,
        title,
        credit_hours: parseCreditHours(hecNumbered[3]),
        course_type: hecNumbered[4] ? hecNumbered[4].trim() : null,
      };
    }
  }

  const compact = line.match(/^\s*([A-Za-z]{2,8}[\s-]?\d{3,6}[A-Za-z]?)\s+(.+?)\s+(\d{1,2}(?:\.\d+)?(?:\s*\([0-9\s,\-+/]+\))?|\d\s*\+\s*\d)\s*$/);
  if (!compact || compact[2].trim().length < 2) return null;
  const credits = parseCreditHours(compact[3]);
  return { code: compact[1], title: compact[2].trim(), credit_hours: credits, course_type: null };
}

export function parseCurriculumText(text: string): ParsedCurriculum {
  const lines = text.replace(/\r/g, "").split("\n").map(line => line.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  const content = lines.join("\n");
  const duration_years = firstNumber(content, [
    /\b(?:program(?:me)?\s+)?duration\s*(?:of\s+the\s+program(?:me)?)?\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i,
    /\bprogram(?:me)?\s+duration[^\n]*\n\s*minimum\s*[:=\-]?\s*(\d+)\s*years?/i,
    /\b(\d+)\s*regular\s+semesters?\s*\(\s*0?(\d+)\s*years?\s*\)/i,
    /\bprogram(?:me)?\s+(?:is\s+)?(?:of\s+)?(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i,
    /\b(\d+(?:\.\d+)?)[- ]year\s+(?:degree|program(?:me)?|bs|bachelor)\b/i,
    /\b(?:duration|length)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i,
  ]);
  const semester_count = firstNumber(content, [
    /\bminimum\s+of\s+0?(\d+)\s+regular\s+semesters\b/i,
    /\b(?:total|no\.?|number)\s+(?:of\s+)?semesters?\s*[:=\-]?\s*(\d{1,2})\b/i,
    /\bprogram(?:me)?\s+(?:has\s+)?(\d{1,2})\s+semesters?\b/i,
    /\bduration\s*[:=\-]?\s*\d+\s*(?:years?|yrs?)[,\s(]+(\d{1,2})[ \t]*semesters?\b/i,
    /\b(\d{1,2})[ \t]*[- ]semesters?\b/i,
  ]);
  const totalFactLines = lines.filter((line, index) => {
    const overallFact = /\b(?:overall|program(?:me)?|degree|curriculum)\b/i.test(line);
    if (/\b(?:semester|trimester|year)\b/i.test(line) && !overallFact) return false;
    const followsSemesterHeading = lines
      .slice(Math.max(0, index - 3), index)
      .some(previousLine => SEMESTER_HEADING.test(previousLine));
    return overallFact || !followsSemesterHeading;
  });
  const course_count = firstNumber(totalFactLines.join("\n"), [
    /\b(?:total|no\.?|number)\s+(?:of\s+)?(?:courses?|subjects?)\s*[:=\-]?\s*(\d{1,3})\b(?!\s*credit)/i,
    /\b(?:courses?|subjects?)\s*[:=\-]\s*(?:total\s*)?(\d{1,3})\b(?!\s*credit)/i,
  ]);
  const total_credit_hours = firstNumber(totalFactLines.join("\n"), [
    /\bminimum\s+credit\s+hours\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\b/i,
    /\b(?:overall\s+)?total\s+credit\s+hours?\s*[:=\-]?\s*(\d+(?:\.\d+)?)\b/i,
    /\b(?:total\s+)?credit\s+hours?\s+(?:required|for\s+completion)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\b/i,
    /\b(?:total\s+)?credits?\s+(?:required|for\s+completion)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\b/i,
    /\b(?:min(?:imum)?\.?\s*)?(?:total\s+)?(?:cr\.?\s*hrs?|c\.?h\.?|credit\s+hours?)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\b/i,
    /\b(?:credits?|cr\.?\s*hrs?)\s*[:=\-]\s*(\d{2,3}(?:\.\d+)?)\b/i,
  ]);

  const semesters = new Map<number, CurriculumSemester>();
  const uniqueCourses = new Map<string, { credit_hours: number | null; semester: number }>();
  let currentSemester: number | null = null;
  let pendingCode: string | null = null;
  let pendingTitle: string | null = null;
  let ambiguousSemesterHeading = false;

  const addCourse = (code: string, title: string, creditHours: number | null, courseType: string | null): void => {
    if (currentSemester === null || title.trim().length < 2) return;
    const semester = semesters.get(currentSemester) ?? {
      number: currentSemester,
      label: `Semester ${currentSemester}`,
      total_credit_hours: null,
      courses: [],
    };
    const normalizedCode = code.replace(/\s+/g, "").toUpperCase();
    if (!semester.courses.some(course => course.code.replace(/\s+/g, "").toUpperCase() === normalizedCode || course.title.toLowerCase() === title.toLowerCase())) {
      semester.courses.push({ code, title: title.trim(), credit_hours: creditHours, course_type: courseType });
    }
    const existing = uniqueCourses.get(normalizedCode);
    if (!existing) uniqueCourses.set(normalizedCode, { credit_hours: creditHours, semester: currentSemester });
    else if (existing.credit_hours !== creditHours) existing.credit_hours = null;
    semesters.set(currentSemester, semester);
  };
  const flushPending = (): void => {
    if (pendingCode && pendingTitle) addCourse(pendingCode, pendingTitle, null, null);
    pendingCode = null;
    pendingTitle = null;
  };

  for (const line of lines) {
    const heading = line.match(SEMESTER_HEADING);
    if (heading) {
      const token = heading[1] || heading[2];
      const remainder = heading[3] ?? "";
      const number = semesterNumber(token);
      if (number !== null && number > 0) {
        flushPending();
        pendingCode = null;
        pendingTitle = null;
        if (isCombinedSemesterHeading(remainder)) {
          currentSemester = null;
          ambiguousSemesterHeading = true;
          continue;
        }
        currentSemester = number;
        if (!semesters.has(number)) semesters.set(number, { number, label: line, total_credit_hours: null, courses: [] });
        continue;
      }
    }

    if (currentSemester !== null) {
      const semesterTotal = line.match(/(?:semester\s+)?(?:total\s+)?credit\s+hours?\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i);
      if (semesterTotal && /\b(?:total|semester)\b/i.test(line)) {
        const semester = semesters.get(currentSemester)!;
        semester.total_credit_hours = Number(semesterTotal[1]);
      }
    }

    const row = parseCourseRow(line);
    if (row && currentSemester !== null) {
      flushPending();
      addCourse(row.code, row.title, row.credit_hours, row.course_type);
      pendingCode = null;
      pendingTitle = null;
      continue;
    }

    if (currentSemester !== null && COURSE_CODE.test(line)) {
      flushPending();
      pendingCode = line;
      pendingTitle = null;
      continue;
    }
    if (currentSemester !== null && pendingCode && !pendingTitle && line.length <= 180 && !/^\d+(?:\.\d+)?$/.test(line)) {
      pendingTitle = line;
      continue;
    }
    if (currentSemester !== null && pendingCode && pendingTitle && parseCreditHours(line) !== null) {
      addCourse(pendingCode, pendingTitle, parseCreditHours(line), null);
      pendingCode = null;
      pendingTitle = null;
      continue;
    }
    if (pendingCode && pendingTitle && !/^\d/.test(line)) flushPending();
  }
  flushPending();

  const identifiedSemesters = [...semesters.keys()].sort((left, right) => left - right);
  const consecutiveSemesters = identifiedSemesters.length > 0
    && identifiedSemesters.every((number, index) => number === index + 1);
  const everySemesterHasCourses = identifiedSemesters.length > 0
    && identifiedSemesters.every(number => (semesters.get(number)?.courses.length ?? 0) > 0);
  const matchesStatedTotal = semester_count === null
    || identifiedSemesters[identifiedSemesters.length - 1] === semester_count;
  const coherentScheme = !ambiguousSemesterHeading
    && consecutiveSemesters
    && everySemesterHasCourses
    && matchesStatedTotal
    && identifiedSemesters.length >= (semester_count === 1 ? 1 : 2);
  const semesterRows = coherentScheme
    ? [...semesters.values()].sort((left, right) => left.number - right.number)
    : [];
  for (const semester of semesterRows) {
    if (semester.total_credit_hours === null && semester.courses.every(course => course.credit_hours !== null)) {
      semester.total_credit_hours = semester.courses.reduce((total, course) => total + (course.credit_hours ?? 0), 0);
    }
  }

  const unique = [...uniqueCourses.values()];
  const derivedCredits = coherentScheme && unique.length > 0 && unique.every(course => course.credit_hours !== null)
    ? unique.reduce((total, course) => total + (course.credit_hours ?? 0), 0)
    : null;
  const derivedSemesterCount = coherentScheme ? identifiedSemesters.length : null;
  const academic_system = /\btrimester\b/i.test(content)
    ? "trimester"
    : semesterRows.length > 0 || semester_count !== null || (content.match(/\bsemester\b/gi)?.length ?? 0) >= 2
      ? "semester"
      : /\b(?:annual\s+(?:system|scheme|examination)|annual\s+exams?)\b/i.test(content) ? "annual" : "unknown";

  const methods: string[] = [];
  if (course_count !== null) methods.push("Course count uses the explicit total stated by HEC.");
  else if (coherentScheme && unique.length > 0) methods.push("Course count is the number of unique course-code rows under a complete, consecutive semester scheme.");
  if (total_credit_hours === null && derivedCredits !== null) methods.push("Total credit hours sum the unique semester-scheme course rows; every row states credits.");
  if (semester_count === null && derivedSemesterCount !== null) methods.push("Semester count uses the complete, consecutive semester headings in the parsed scheme.");

  return {
    duration_years,
    semester_count: semester_count ?? derivedSemesterCount,
    course_count: course_count ?? (coherentScheme && unique.length > 0 ? unique.length : null),
    total_credit_hours: total_credit_hours ?? derivedCredits,
    academic_system,
    semesters: semesterRows,
    counting_method: methods.length > 0 ? methods.join(" ") : null,
  };
}

function levelSections(lines: string[]): Array<{ level: string; text: string }> | null {
  const sections = new Map<string, string[]>();
  let currentLevel: string | null = null;
  for (const line of lines) {
    const match = line.match(LEVEL_HEADING);
    if (match && line.length <= 140 && /\b(?:program(?:me)?|curriculum|scheme|semester|duration|hons?|honours?|degree)\b/i.test(line)) {
      currentLevel = normalizeLevel(match[1]);
      const existing = sections.get(currentLevel) ?? [];
      existing.push(line);
      sections.set(currentLevel, existing);
    } else if (currentLevel) {
      sections.get(currentLevel)!.push(line);
    }
  }
  if (sections.size < 2) return null;
  return [...sections.entries()].map(([level, sectionLines]) => ({ level, text: sectionLines.join("\n") }));
}

function documentType(url: string): "pdf" | "docx" | "doc" | null {
  const pathname = new URL(url).pathname.toLowerCase();
  if (pathname.endsWith(".pdf")) return "pdf";
  if (pathname.endsWith(".docx")) return "docx";
  if (pathname.endsWith(".doc")) return "doc";
  return null;
}

function documentSource(discipline: CurriculumDiscipline, url: string, requestDelayMs: number): SourceRegistryEntry {
  return SourceRegistryEntrySchema.parse({
    id: `curriculum-document-${slugify(discipline.id)}`,
    name: `${discipline.name} official HEC curriculum document`,
    url,
    source_type: "hec_curricula",
    university_id: null,
    enabled: true,
    schedule: "weekly",
    content_type: documentType(url) ?? "html",
    official: true,
    allowed_hosts: ["hec.gov.pk"],
    selectors: { content: "body" },
    patterns: {},
    robots_policy: {
      respect: true,
      user_agent: "RaahnumaSourceBot/1.0 (HEC curriculum catalog)",
      request_delay_ms: requestDelayMs,
    },
    fetch_state: { etag: null, last_modified: null, last_checked_at: null, content_hash: null },
  });
}

function unverifiedTrust(source: SourceRegistryEntry, retrievedAt: string, notes: string): TrustFields {
  return {
    source_url: source.url,
    source_title: source.name,
    last_verified: retrievedAt,
    verified_by: null,
    status: "UNVERIFIED",
    confidence: "low",
    notes,
    retrieved_on: retrievedAt,
  };
}

function makeDetail(
  discipline: CurriculumDiscipline,
  parsed: ParsedCurriculum | null,
  degreeLevel: string | null,
  status: CurriculumDetail["extraction_status"],
  trust: TrustFields,
  notes?: string
): CurriculumDetail {
  return {
    id: `detail_${discipline.id}${degreeLevel ? `_${slugify(degreeLevel)}` : ""}`,
    discipline_id: discipline.id,
    degree_level: degreeLevel,
    duration_years: parsed?.duration_years ?? null,
    semester_count: parsed?.semester_count ?? null,
    course_count: parsed?.course_count ?? null,
    total_credit_hours: parsed?.total_credit_hours ?? null,
    academic_system: parsed?.academic_system ?? "unknown",
    semesters: parsed?.semesters ?? [],
    extraction_status: status,
    counting_method: parsed?.counting_method ?? null,
    draft: discipline.draft,
    trust: notes ? { ...trust, notes } : trust,
  };
}

async function checkDocument(
  source: SourceRegistryEntry,
  previous: CurriculumDetail | undefined,
  options: CurriculumDocumentOptions
): Promise<SourceCheckResult> {
  return checkSource({
    ...source,
    fetch_state: {
      ...source.fetch_state,
      content_hash: previous?.trust.snapshot_ref ?? null,
    },
  }, options);
}

export async function enrichCurriculumDetails(
  disciplines: CurriculumDiscipline[],
  previousDetails: CurriculumDetail[],
  options: CurriculumDocumentOptions = {}
): Promise<{ details: CurriculumDetail[]; runs: SourceCheckResult["run"][]; warnings: string[] }> {
  const now = options.now ?? (() => new Date());
  const details: CurriculumDetail[] = [];
  const runs: SourceCheckResult["run"][] = [];
  const warnings: string[] = [];

  for (const discipline of disciplines) {
    const url = discipline.curriculum_url;
    if (!url) {
      details.push(makeDetail(discipline, null, null, "not_stated", {
        ...discipline.trust,
        notes: "HEC does not link a curriculum document for this discipline, so no breakdown is stated.",
      }));
      continue;
    }

    const type = documentType(url);
    const source = documentSource(discipline, url, options.requestDelayMs ?? 1000);
    const previous = previousDetails.find(detail => detail.discipline_id === discipline.id && detail.trust.source_url === url);
    if (!type) {
      const retrievedAt = now().toISOString();
      const trust = unverifiedTrust(source, retrievedAt, "The linked HEC resource is not a supported PDF, DOCX, or DOC document.");
      details.push(makeDetail(discipline, null, null, "unsupported", trust));
      warnings.push(`${discipline.name}: linked curriculum format is unsupported`);
      continue;
    }

    try {
      const checked = await checkDocument(source, previous, options);
      runs.push(checked.run);
      if (checked.run.status === "unchanged" && previous && !checked.text) {
        details.push(...previousDetails.filter(detail => detail.discipline_id === discipline.id && detail.trust.source_url === url));
        continue;
      }
      if (checked.run.status !== "success" && checked.run.status !== "unchanged") {
        if (previous) {
          details.push(...previousDetails.filter(detail => detail.discipline_id === discipline.id && detail.trust.source_url === url));
          warnings.push(`${discipline.name}: curriculum document check failed; previous verified breakdown was preserved`);
        } else {
          details.push(makeDetail(discipline, null, null, "failed", unverifiedTrust(source, checked.run.finished_at, checked.run.error ?? "Curriculum document could not be read.")));
          warnings.push(`${discipline.name}: ${checked.run.error ?? "curriculum document extraction failed"}`);
        }
        continue;
      }

      const lines = checked.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const sections = levelSections(lines);
      const candidates = sections
        ? sections.map(section => ({ level: section.level, parsed: parseCurriculumText(section.text) })).filter(candidate => hasFacts(candidate.parsed))
        : [{ level: discipline.degree_levels.length === 1 ? normalizeLevel(discipline.degree_levels[0]) : null, parsed: parseCurriculumText(checked.text) }];
      if (candidates.length === 0 || candidates.every(candidate => !hasFacts(candidate.parsed))) {
        details.push(makeDetail(discipline, null, sections?.[0]?.level ?? null, "not_stated", officialTrust(source, checked.run.finished_at, checked.contentHash!, "The official document was readable but did not state an unambiguous curriculum breakdown.")));
        continue;
      }

      for (const candidate of candidates.filter(candidate => hasFacts(candidate.parsed))) {
        details.push(makeDetail(
          discipline,
          candidate.parsed,
          candidate.level,
          "extracted",
          officialTrust(source, checked.run.finished_at, checked.contentHash!, discipline.draft ? "Facts come from the latest HEC draft curriculum and remain labeled as draft." : undefined)
        ));
      }
    } catch (error) {
      const retrievedAt = now().toISOString();
      const message = error instanceof Error ? error.message : "Curriculum document extraction failed";
      if (previous) {
        details.push(...previousDetails.filter(detail => detail.discipline_id === discipline.id && detail.trust.source_url === url));
        warnings.push(`${discipline.name}: ${message}; previous verified breakdown was preserved`);
      } else {
        details.push(makeDetail(discipline, null, null, "failed", unverifiedTrust(source, retrievedAt, message)));
        warnings.push(`${discipline.name}: ${message}`);
      }
    }
  }

  details.sort((left, right) => left.discipline_id.localeCompare(right.discipline_id) || (left.degree_level ?? "").localeCompare(right.degree_level ?? ""));
  return { details, runs, warnings };
}
