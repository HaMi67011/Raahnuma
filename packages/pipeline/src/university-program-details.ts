import * as cheerio from "cheerio";
import type { ProgramCourse, ProgramFee, ProgramOffering, TrustFields } from "@raahnuma/schema";
import { extractExamPattern } from "./academic-pattern";
import { parseCurriculumText } from "./curriculum-documents";
import { htmlToText } from "./normalization";

export interface UniversityProgramDetails {
  duration_years: number | null;
  semester_count: number | null;
  course_count: number | null;
  credit_hours: number | null;
  academic_system: "semester" | "annual" | "trimester" | "unknown" | null;
  exam_components: string[];
  courses: ProgramCourse[];
  fees: ProgramFee[];
}

interface ProgramDetailInput {
  text: string;
  html?: string | null;
  sourceUrl: string;
  verifiedAt: string;
  programName?: string;
}

const FEE_CONTEXT = /\b(?:fee|fees|tuition|charges?|deposit)\b/i;
const PROGRAM_HEADING = /^\s*(?:AD|AS|AA|AAS|BA|B\.A|BBA|B\.B\.A|BCS|B\.CS|BDS|BEd|B\.Ed|BE|B\.E|BFA|BHM|BS|B\.S|BSc|B\.Sc|BSN|BSW|BTech|B\.Tech|DNP|DPT|DVM|EdD|LLB|L\.L\.B|LLM|MA|M\.A|MBA|M\.B\.A|MEd|M\.Ed|MEng|M\.Eng|MFA|MPhil|M\.Phil|MSc|M\.Sc|MS|M\.S|MSN|MTech|M\.Tech|Ph\.?D|Pharm\.?D|bachelor\s+of|master\s+of|doctor\s+of)\b/i;
const AMOUNT = /\b(\d{1,3}(?:,\d{3})+|\d{2,9})(?:\.\d{1,2})?\s*(?:\/-)?/;
const CURRENCY = /\bPKR\b|\bRs\.|\bRs\b|\bRupees?\b|₨/i;
const AMOUNT_CURRENCY = new RegExp(`(?:${CURRENCY.source})|\\$|£|€`, "i");

function normalizedName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function feeBlocks(input: ProgramDetailInput): string[] {
  const blocks: string[] = [];
  if (input.html) {
    const $ = cheerio.load(input.html);
    $("tr, li, p, .fee-row, .card, article").each((_index, node) => {
      const block = $(node).text().replace(/\s+/g, " ").trim();
      if (input.programName && !normalizedName(block).includes(normalizedName(input.programName))) return;
      if (block.length > 0 && block.length <= 1200) blocks.push(block);
    });
  }
  const text = input.html ? htmlToText(input.html) : input.text;
  const lines = text.split(/\r?\n+/).map(line => line.trim()).filter(Boolean);
  if (!input.programName) {
    blocks.push(...lines);
  } else {
    const programName = normalizedName(input.programName);
    lines.forEach((line, index) => {
      if (!normalizedName(line).includes(programName)) return;
      let end = Math.min(lines.length, index + 15);
      for (let next = index + 1; next < end; next += 1) {
        if (PROGRAM_HEADING.test(lines[next]) && normalizedName(lines[next]) !== programName) {
          end = next;
          break;
        }
      }
      blocks.push(lines.slice(index, end).join("\n"));
    });
  }
  return [...new Set(blocks)];
}

function feeFrequency(label: string, context: string): ProgramFee["frequency"] {
  const value = `${label} ${context}`.toLowerCase();
  if (/per\s+credit(?:\s+hour)?|credit\s+hour\s+rate/.test(value)) return "per_credit_hour";
  if (/per\s+semester|semester\s+fee|each\s+semester/.test(value)) return "per_semester";
  if (/per\s+month|monthly/.test(value)) return "per_month";
  if (/per\s+year|annual|yearly/.test(value)) return "per_year";
  if (/\btotal\b|complete\s+program|full\s+program|program\s+fee/.test(value)) return "total";
  if (/one[ -]time|admission|application|registration|security\s+deposit|deposit/.test(value)) return "one_time";
  return "unknown";
}

function feeCurrency(context: string): string | null {
  const match = context.match(CURRENCY);
  if (match) return "PKR";
  if (/\$/.test(context)) return "USD";
  if (/£/.test(context)) return "GBP";
  if (/€/.test(context)) return "EUR";
  return null;
}

function statedFeeAmount(line: string): RegExpExecArray | null {
  const matches = [...line.matchAll(new RegExp(AMOUNT.source, "gi"))];
  const currencyBefore = new RegExp(`(?:${AMOUNT_CURRENCY.source})\\s*$`, "i");
  const currencyAfter = new RegExp(`^\\s*(?:${AMOUNT_CURRENCY.source})`, "i");
  const currencyAmount = matches.find(match => {
    const index = match.index ?? 0;
    return currencyBefore.test(line.slice(0, index)) || currencyAfter.test(line.slice(index + match[0].length));
  });
  if (currencyAmount) return currencyAmount;

  const plausible = matches.filter(match => {
    const value = Number(match[1].replace(/,/g, ""));
    if (!match[1].includes(",") && value >= 1900 && value <= 2100) return false;
    return !(!match[1].includes(",") && /\bcredit\s+hours?\b/i.test(line) && value < 1000);
  });
  return plausible.length === 1 ? plausible[0] : null;
}

export function extractPerProgramFees(input: ProgramDetailInput): ProgramFee[] {
  const text = input.html ? htmlToText(input.html) : input.text;
  const lines = text.split(/\r?\n+/).map(line => line.trim()).filter(line => (
    FEE_CONTEXT.test(line) && /\bper\s+program\b|\bfee\s+for\s+each\s+program\b/i.test(line)
  ));
  if (lines.length === 0) return [];
  return extractProgramFees({
    text: lines.join("\n"),
    sourceUrl: input.sourceUrl,
    verifiedAt: input.verifiedAt,
  });
}

export function extractProgramFees(input: ProgramDetailInput): ProgramFee[] {
  const fees = new Map<string, ProgramFee>();

  if (input.html) {
    const $ = cheerio.load(input.html);
    $("table").each((_ti, table) => {
      const tableText = $(table).text().replace(/\s+/g, " ");
      const tableHasFeeContext = FEE_CONTEXT.test(tableText) || CURRENCY.test(tableText);
      if (!tableHasFeeContext) return;

      const headers = $(table)
        .find("thead tr").first().find("th, td")
        .map((_j, el) => $(el).text().replace(/\s+/g, " ").trim())
        .get();
      const firstRowHeaders = headers.length > 0
        ? headers
        : $(table).find("tr").first().find("th").map((_j, el) => $(el).text().replace(/\s+/g, " ").trim()).get();

      $(table).find("tr").each((_i, tr) => {
        const cells = $(tr).find("td").map((_j, el) => $(el).text().replace(/\s+/g, " ").trim()).get();
        if (cells.length < 2) return;
        const labelCell = cells[0];
        if (!labelCell || labelCell.length < 2) return;
        const rowText = cells.join(" ");
        if (!FEE_CONTEXT.test(rowText) && !FEE_CONTEXT.test(firstRowHeaders.join(" ")) && !CURRENCY.test(rowText)) return;

        if (input.programName) {
          const normRow = normalizedName(rowText);
          const normProg = normalizedName(input.programName);
          const matchesProg = normRow.includes(normProg);
          const isGeneralFee = /\b(?:admission\s+fee|application\s+(?:processing\s+)?fee|security\s+deposit|registration\s+fee|per\s+credit\s+hour)\b/i.test(labelCell);
          if (!matchesProg && !isGeneralFee) return;
        }

        // Handle multi-column fee tables using column headers when available
        for (let col = 1; col < cells.length; col++) {
          const cellVal = cells[col];
          const colHeader = firstRowHeaders[col] ?? "";
          if (!cellVal) continue;
          if (/credit|semester\s*#?|duration|years?|sr\.?\s*no/i.test(colHeader) && !FEE_CONTEXT.test(colHeader)) continue;
          const amountMatch = statedFeeAmount(cellVal);
          if (!amountMatch) continue;
          const amount = Number(amountMatch[1].replace(/,/g, ""));
          if (!Number.isFinite(amount) || amount < 500 || amount > 100_000_000) continue;
          if (!cellVal.includes(",") && amount >= 1900 && amount <= 2100 && !CURRENCY.test(cellVal)) continue;

          const currency = feeCurrency(cellVal) ?? feeCurrency(colHeader) ?? feeCurrency(labelCell) ?? (CURRENCY.test(tableText) ? "PKR" : null);
          const combinedLabel = colHeader && cells.length > 2 && FEE_CONTEXT.test(colHeader)
            ? `${labelCell} — ${colHeader}`
            : labelCell;
          const label = combinedLabel.slice(0, 160);
          const frequency = feeFrequency(label, `${colHeader} ${cellVal} ${tableText.slice(0, 200)}`);
          const key = `${label.toLowerCase()}|${amount}|${currency ?? ""}|${frequency}`;
          fees.set(key, { label, amount, currency, frequency, source_url: input.sourceUrl, last_verified: input.verifiedAt });
        }
      });
    });
  }

  for (const block of feeBlocks(input)) {
    if (!FEE_CONTEXT.test(block)) continue;
    for (const line of block.split(/\r?\n+|;/)) {
      if (!FEE_CONTEXT.test(line)) continue;
      const amountMatch = statedFeeAmount(line);
      if (!amountMatch) continue;
      const amount = Number(amountMatch[1].replace(/,/g, ""));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) continue;
      const currency = feeCurrency(line);
      const remainder = line.slice((amountMatch.index ?? 0) + amountMatch[0].length);
      if (/^\s*(?:-|–|to)\s*(?:PKR|Rs\.?|₨)?\s*\d/i.test(remainder)) continue;
      const rawLabel = line.slice(0, amountMatch.index ?? 0)
        .replace(/^[\s|:>•-]+/, "")
        .replace(/\b(?:PKR|Rs\.?|Rupees?)\s*$/i, "")
        .replace(/[\s|:=-]+$/, "")
        .trim();
      const label = rawLabel.length >= 2 ? rawLabel.slice(0, 160) : "Fee";
      const frequency = feeFrequency(label, line);
      const key = `${label.toLowerCase()}|${amount}|${currency ?? ""}|${frequency}`;
      fees.set(key, { label, amount, currency, frequency, source_url: input.sourceUrl, last_verified: input.verifiedAt });
    }
  }
  return [...fees.values()].slice(0, 30);
}

export function extractCoursesFromHtml(html: string): ProgramCourse[] {
  const $ = cheerio.load(html);
  const courses: ProgramCourse[] = [];
  const seen = new Set<string>();
  const romanMap: Record<string, number> = {
    i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
    "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6, "7th": 7, "8th": 8, "9th": 9, "10th": 10,
  };

  const parseSemNumber = (text: string): number | null => {
    const m1 = text.match(/\bsemester\s*[-:#]?\s*([0-9]{1,2}|[ivx]{1,4})\b/i);
    if (m1) {
      const n = romanMap[m1[1].toLowerCase()] ?? parseInt(m1[1], 10);
      return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null;
    }
    const m2 = text.match(/\b(1st|2nd|3rd|[4-9]th|10th|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+semester\b/i);
    if (m2) {
      return romanMap[m2[1].toLowerCase()] ?? null;
    }
    return null;
  };

  const parseCreditsCell = (crText: string): number | null => {
    if (!crText) return null;
    const sumMatch = crText.match(/(\d)\s*\+\s*(\d)/);
    if (sumMatch) return parseInt(sumMatch[1], 10) + parseInt(sumMatch[2], 10);
    const parenMatch = crText.match(/^(\d{1,2})\s*\(/);
    if (parenMatch) return parseInt(parenMatch[1], 10);
    const simpleMatch = crText.match(/^(\d{1,2})(?:\.\d)?$/);
    if (simpleMatch) {
      const n = parseInt(simpleMatch[1], 10);
      return n >= 0 && n <= 12 ? n : null;
    }
    return null;
  };

  const addCourse = (sem: number, code: string, title: string, creditHours: number | null, courseType: string | null) => {
    const cleanCode = code.replace(/\s+/g, "").toUpperCase();
    const cleanTitle = title.replace(/\s+/g, " ").trim();
    if (cleanTitle.length < 2 || /^(?:total|sub[- ]?total|credit\s+hours?|course\s+title)$/i.test(cleanTitle)) return;
    const key = `${sem}|${cleanCode}|${cleanTitle.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    courses.push({
      semester_number: sem,
      code: cleanCode,
      title: cleanTitle,
      credit_hours: creditHours,
      course_type: courseType && courseType.length <= 60 ? courseType : null,
    });
  };

  const CODE_REGEX = /^[A-Za-z]{2,6}\s*[-]?\s*[0-9xX]{3,5}[A-Za-z]?$/;
  const CODE_WITH_TITLE_REGEX = /^([A-Za-z]{2,6}\s*[-]?\s*[0-9xX]{3,5}[A-Za-z]?)\s+(.+)$/;

  $("table").each((_tableIndex, table) => {
    // Check preceding heading / caption for semester context
    let currentSemester: number | null = parseSemNumber($(table).find("caption").text());
    if (currentSemester === null) {
      const prev = $(table).prevAll("h1, h2, h3, h4, h5, h6, p, div, button, .card-header").first().text();
      currentSemester = parseSemNumber(prev);
    }
    if (currentSemester === null) {
      const parentHeader = $(table).parent().prevAll("h1, h2, h3, h4, h5, h6, button, .card-header").first().text();
      currentSemester = parseSemNumber(parentHeader);
    }

    $(table).find("tr").each((_rowIndex, row) => {
      const text = $(row).text().replace(/\s+/g, " ").trim();
      if (text.length <= 80) {
        const semInRow = parseSemNumber(text);
        if (semInRow !== null) {
          currentSemester = semInRow;
          return;
        }
      }
      const cells = $(row).find("td").map((_i, el) => $(el).text().replace(/\s+/g, " ").trim()).get();
      if (cells.length < 3 || currentSemester === null) return;

      // Layout A: [Sr#, "CS1002 Programming Fundamentals", "3+1", Type?]
      const combinedMatch = cells[1]?.match(CODE_WITH_TITLE_REGEX);
      if (combinedMatch) {
        addCourse(currentSemester, combinedMatch[1], combinedMatch[2], parseCreditsCell(cells[2] ?? ""), cells[3] || null);
        return;
      }

      // Layout B: ["CS-101", "Programming Fundamentals", "3", Type?]
      if (CODE_REGEX.test(cells[0])) {
        addCourse(currentSemester, cells[0], cells[1], parseCreditsCell(cells[2] ?? ""), cells[3] || null);
        return;
      }

      // Layout C: [Sr#, "CS-101", "Programming Fundamentals", "3", Type?]
      if (cells.length >= 4 && /^\d{1,2}\.?$/.test(cells[0]) && CODE_REGEX.test(cells[1])) {
        addCourse(currentSemester, cells[1], cells[2], parseCreditsCell(cells[3] ?? ""), cells[4] || null);
      }
    });
  });

  return courses;
}

export function extractUniversityProgramDetails(input: ProgramDetailInput): UniversityProgramDetails {
  const text = input.html ? htmlToText(input.html) : input.text;
  const parsed = parseCurriculumText(text);
  const pattern = extractExamPattern(text);
  const htmlCourses = input.html ? extractCoursesFromHtml(input.html) : [];
  const courses = htmlCourses.length > 0
    ? htmlCourses
    : parsed.semesters.flatMap(semester => semester.courses.map(course => ({
        semester_number: semester.number,
        code: course.code,
        title: course.title,
        credit_hours: course.credit_hours,
        course_type: course.course_type,
      })));
  return {
    duration_years: parsed.duration_years,
    semester_count: parsed.semester_count ?? (htmlCourses.length > 0 ? Math.max(...htmlCourses.map(c => c.semester_number ?? 0), 0) || null : null),
    course_count: courses.length > 0 ? courses.length : parsed.course_count,
    credit_hours: parsed.total_credit_hours,
    academic_system: pattern.academic_system !== "unknown"
      ? pattern.academic_system
      : parsed.academic_system !== "unknown" ? parsed.academic_system : null,
    exam_components: pattern.exam_components,
    courses,
    fees: extractProgramFees(input),
  };
}

export function applyUniversityProgramDetails(
  offering: ProgramOffering,
  details: UniversityProgramDetails,
  options: { sourceUrl: string; verifiedAt: string; trust?: TrustFields }
): ProgramOffering {
  const hasCourseFacts = details.courses.length > 0
    || details.semester_count !== null
    || details.course_count !== null;
  const hasExamFacts = details.academic_system !== null || details.exam_components.length > 0;
  const hasAnyFacts = details.duration_years !== null
    || details.credit_hours !== null
    || hasCourseFacts
    || hasExamFacts
    || details.fees.length > 0;
  if (!hasAnyFacts) return offering;

  const existingFees = (offering.fees ?? []).filter(fee => fee.source_url !== options.sourceUrl);
  const fees = details.fees.length > 0
    ? [...existingFees, ...details.fees]
    : offering.fees;
  return {
    ...offering,
    official_program_url: offering.official_program_url ?? options.sourceUrl,
    duration_years: details.duration_years ?? offering.duration_years,
    credit_hours: details.credit_hours ?? offering.credit_hours,
    semester_count: hasCourseFacts ? details.semester_count : offering.semester_count,
    course_count: hasCourseFacts ? details.course_count : offering.course_count,
    academic_system: details.academic_system ?? offering.academic_system,
    exam_components: hasExamFacts
      ? [...new Set([...(offering.exam_components ?? []), ...details.exam_components])]
      : offering.exam_components,
    exam_pattern_source_url: hasExamFacts ? options.sourceUrl : offering.exam_pattern_source_url,
    exam_pattern_last_verified: hasExamFacts ? options.verifiedAt : offering.exam_pattern_last_verified,
    courses: details.courses.length > 0 ? details.courses : offering.courses,
    course_details_source_url: hasCourseFacts ? options.sourceUrl : offering.course_details_source_url,
    course_details_last_verified: hasCourseFacts ? options.verifiedAt : offering.course_details_last_verified,
    fees,
    last_seen_on_official_site: options.verifiedAt,
    trust: options.trust ?? offering.trust,
  };
}
