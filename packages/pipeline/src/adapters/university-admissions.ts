import * as cheerio from "cheerio";
import type { Deadline, MeritRecord, ProgramOffering } from "@raahnuma/schema";
import { isPostgraduateProgramName, looksLikeProgramName, normalizeProgramName, resolveDegreeId, stripDegreePrefix } from "../aliases";
import { resolveDisciplineId } from "../curriculum-identity";
import { extractExamPattern } from "../academic-pattern";
import { htmlToText } from "../normalization";
import { inferCycle, inferExplicitCycle, parseClosingMerits, parseDates } from "../parsers";
import { assertOfficialUrl } from "../robots";
import { officialTrust, reviewTrust, stableId } from "../trust";
import { extractPerProgramFees, extractUniversityProgramDetails } from "../university-program-details";
import type { AdapterContext, AdapterResult } from "../types";
import { emptyAdapterResult } from "../types";

interface ProgramCandidate {
  name: string;
  url: string | null;
  blockText: string;
  cycleContext: string;
  ambiguousBlock: boolean;
}

type MeritWithKey = MeritRecord & { id: string };

interface MappedProgram {
  name: string;
  programId: string;
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cycleYear(cycle: string | null): number | null {
  const year = cycle?.match(/\b(20\d{2})\b/)?.[0];
  return year ? Number(year) : null;
}

function cleanProgramCandidateName(value: string): string {
  return cleanText(value)
    .split(/\s+[–—]\s+|\||\bEligibility Criteria\b|\bFee Structure\b/i)[0]
    .replace(/\s+(?:(?:main|new|north|south)\s+)?campus\s*(?:\([^)]*\))?\s*$/i, "")
    .trim();
}

function officialLink(context: AdapterContext, href: string | undefined): string | null {
  if (!href || /^(?:javascript|mailto|tel):/i.test(href)) return null;
  try {
    return assertOfficialUrl(new URL(href, context.source.url).toString(), context.source.allowed_hosts).toString();
  } catch {
    return null;
  }
}

function inferAdmissionsStatus(text: string): ProgramOffering["admissions_status"] {
  if (/\b(?:applications?|admissions?|registration)\s+(?:are\s+)?(?:now\s+)?open\b|\bcurrently\s+open\b/i.test(text)) return "open";
  if (/\b(?:applications?|admissions?|registration)\s+(?:are\s+)?(?:now\s+)?closed\b|\bregistration\s+closed\b/i.test(text)) return "closed";
  if (/\badmissions?\s+suspended\b/i.test(text)) return "suspended";
  return "unknown";
}

function inferShift(text: string): ProgramOffering["shift"] {
  if (/\bmorning\s+shift\b/i.test(text)) return "morning";
  if (/\bevening\s+shift\b/i.test(text)) return "evening";
  if (/\bweekend\s+shift\b/i.test(text)) return "weekend";
  if (/\bonline\s+(?:program|degree|shift)\b/i.test(text)) return "online";
  return null;
}

function inferDeadlineType(textBefore: string): Deadline["type"] | null {
  if (/\b(?:entry\s+)?test\b[^.\n]{0,60}\b(?:registration|application)s?\b/i.test(textBefore) && /\b(?:close|last|deadline)\b/i.test(textBefore)) return "test_registration_close";
  if (/\btests?\s+(?:date|schedule|conducted)\b/i.test(textBefore)) return "test_date";
  if (/\bmerit\s+list/i.test(textBefore)) return "merit_list";
  if (/\b(?:commencement|start)\s+of\s+classes?|\bclasses?\s+(?:will\s+)?(?:commence|start)/i.test(textBefore)) return "classes_start";
  if (/\b(?:applications?|registrations?)\s+(?:will\s+)?(?:open|start)|(?:open|start)(?:s|ing)?\s+(?:on|from)\b/i.test(textBefore)) return "application_open";
  if (/\b(?:applications?|registrations?|last date|closing|deadline)\b/i.test(textBefore)) return "application_close";
  return null;
}

function inferSeatType(text: string): string | null {
  const match = text.match(/\b(open merit|general merit|self[- ]finance|foreign|punjab domicile|sindh domicile|reserved seats?)\b/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : null;
}

function inferListRound(text: string): string | null {
  const numbered = text.match(/\bmerit\s+list\s*(?:no\.?|number)?\s*(\d+)\b/i);
  if (numbered) return `Merit List ${numbered[1]}`;
  const ordinal = text.match(/\b(\d+)(?:st|nd|rd|th)\s+merit\s+list\b/i);
  return ordinal ? `Merit List ${ordinal[1]}` : null;
}

function collectHtmlCandidates(context: AdapterContext): ProgramCandidate[] {
  if (!context.html) return [];
  const $ = cheerio.load(context.html);
  const root = $(context.source.selectors.content ?? "body").first();
  const candidates: ProgramCandidate[] = [];

  const addCandidate = (name: string, href: string | undefined, node: ReturnType<typeof $>, genericText = false): void => {
    const cleanName = cleanProgramCandidateName(name);
    const disciplineId = context.curriculumAliases
      ? resolveDisciplineId(cleanName, context.curriculumAliases, context.curriculumDisciplines ?? [])
      : null;
    if (!looksLikeProgramName(cleanName) && !disciplineId) return;
    const row = node.closest("tr");
    const card = node.closest(".card, li, .program-card");
    const block = row.length > 0 ? row : card.length > 0 ? card : node.parent();
    const headings = node.prevAll("h1, h2, h3, h4, h5, h6").first().text();
    const blockHeadings = block.prevAll("h1, h2, h3, h4, h5, h6").first().text();
    const programLinks = block.find("a").filter((_index, anchor) => looksLikeProgramName(cleanText($(anchor).text()))).length;
    candidates.push({
      name: cleanName,
      url: officialLink(context, href),
      blockText: htmlToText(block.html() ?? ""),
      cycleContext: cleanText(`${headings} ${blockHeadings} ${context.text.slice(0, 700)}`),
      ambiguousBlock: programLinks > 1 || genericText,
    });
  };

  root.find(context.source.selectors.program_links ?? "a[href]").each((_index, anchor) => {
    const node = $(anchor);
    addCandidate(node.text(), node.attr("href"), node);
  });

  if (context.source.selectors.program_options) {
    root.find(context.source.selectors.program_options).each((_index, option) => {
      const node = $(option);
      addCandidate(node.text(), undefined, node);
    });
  }

  root.find('[data-program], .program-name, .program-list li, .programs li, .program-card h2, .program-card h3, .program-card h4, table td').each((_index, element) => {
    const node = $(element);
    const value = cleanText(node.text());
    if (value.length > 0 && value.length <= 180) addCandidate(value, undefined, node);
  });

  root.find('h2, h3, h4, li, p').each((_index, element) => {
    const node = $(element);
    const value = cleanText(node.text());
    if (value.length > 0 && value.length <= 180) addCandidate(value, undefined, node, true);
  });

  return candidates;
}

function collectTextCandidates(context: AdapterContext): ProgramCandidate[] {
  return context.text.split(/\r?\n+/).flatMap(line => {
    const blockText = cleanText(line);
    if (blockText.length > 240) return [];
    const contextMatch = blockText.match(/\b(?:applications?|admissions?|registration|last\s+date|closing\s+date|closing\s+merit|minimum\s+aggregate|deadline|duration|credit\s+hours?|assessment|examination)\b/i);
    const name = cleanProgramCandidateName(contextMatch?.index ? blockText.slice(0, contextMatch.index) : blockText);
    const mappedDiscipline = context.curriculumAliases
      ? resolveDisciplineId(name, context.curriculumAliases, context.curriculumDisciplines ?? [])
      : null;
    if ((!looksLikeProgramName(name) && !mappedDiscipline) || name.length > 160) return [];
    return [{
      name,
      url: null,
      blockText,
      cycleContext: context.text.slice(0, 700),
      ambiguousBlock: false,
    }];
  });
}

function collectDeadlineBlocks(context: AdapterContext): string[] {
  if (!context.html) {
    return context.text.split(/\r?\n+/).map(line => line.trim()).filter(line => line.length > 0 && line.length <= 2500);
  }
  const $ = cheerio.load(context.html);
  const root = $(context.source.selectors.content ?? "body").first();
  const blocks: string[] = [];
  const deadlineRows = context.source.selectors.deadline_rows?.trim() || "tr, li, p, article, .card, .deadline, .important-date";
  root.find(deadlineRows).each((_index, node) => {
    const element = $(node);
    const localHeading = element.closest(".card, article, section, li").find("h1, h2, h3, h4, h5, h6").first().text().replace(/\s+/g, " ").trim();
    const heading = [localHeading, element.prevAll("h1, h2, h3, h4, h5, h6").first().text().replace(/\s+/g, " ").trim()]
      .filter(Boolean).join(" ");
    const tableHeading = element.closest("table").prevAll("h1, h2, h3, h4, h5, h6, p, strong").first().text().replace(/\s+/g, " ").trim();
    const block = [heading, tableHeading, htmlToText(element.html() ?? "")].filter(Boolean).join("\n").trim();
    const cycleContext = [heading, tableHeading, context.text.slice(0, 1200)].filter(Boolean).join("\n");
    const defaultYear = cycleYear(inferExplicitCycle(cycleContext) ?? inferCycle(cycleContext));
    if (block.length > 0 && block.length <= 3000 && parseDates(block, defaultYear).length > 0) blocks.push(block);
  });
  return [...new Set(blocks)];
}

function pageLevelContext(context: AdapterContext): string {
  if (!context.html) return context.text.slice(0, 700);
  const $ = cheerio.load(context.html);
  const headingSelector = context.source.selectors.page_heading?.trim() || "h1";
  return $(headingSelector).map((_index, heading) => cleanText($(heading).text())).get().join("\n");
}

function cyclesCompatible(left: string | null, right: string | null): boolean {
  if (!left || !right || left === right) return true;
  const leftYear = cycleYear(left);
  const rightYear = cycleYear(right);
  if (leftYear === null || rightYear === null || leftYear !== rightYear) return false;
  const leftSeason = /\b(?:fall|autumn|spring|summer)\b/i.test(left);
  const rightSeason = /\b(?:fall|autumn|spring|summer)\b/i.test(right);
  return !leftSeason || !rightSeason;
}

function programsForDeadlineBlock(block: string, programs: MappedProgram[], cycleContext: string): string[] {
  const blockCycle = inferExplicitCycle(block);
  const contextCycle = inferExplicitCycle(cycleContext);
  const cycleCompatible = cyclesCompatible(blockCycle, contextCycle);
  const searchable = cycleCompatible ? `${block}\n${cycleContext}` : block;
  const normalizedBlock = normalizeProgramName(searchable);
  const matched = programs.filter(program => {
    const names = [normalizeProgramName(program.name), stripDegreePrefix(program.name)]
      .filter(name => name.length >= 4);
    return names.some(name => normalizedBlock.includes(name));
  }).map(program => program.programId);
  if (matched.length > 0) return [...new Set(matched)];
  const undergraduateSchedule = /\b(?:undergraduate|bachelor(?:'s)?|b\.?s\.?)\b/i.test(searchable);
  if (undergraduateSchedule && cycleCompatible) {
    return programs.filter(program => !isPostgraduateProgramName(program.name)).map(program => program.programId);
  }
  return programs.length === 1 ? [programs[0].programId] : [];
}

export function adaptUniversityAdmissions(context: AdapterContext): AdapterResult {
  const result = emptyAdapterResult();
  if (!context.source.university_id) {
    result.warnings.push("University admissions source has no university mapping");
    return result;
  }

  const collected = [...collectHtmlCandidates(context), ...collectTextCandidates(context)];
  const uniqueCandidates = new Map<string, ProgramCandidate>();
  for (const candidate of collected) {
    const normalized = normalizeProgramName(candidate.name);
    const existing = uniqueCandidates.get(normalized);
    if (!existing || (!existing.url && candidate.url)) uniqueCandidates.set(normalized, candidate);
  }

  const perProgramFees = extractPerProgramFees({
    text: context.text,
    html: context.html,
    sourceUrl: context.source.url,
    verifiedAt: context.retrievedAt,
  });
  const mappedPrograms = new Map<string, MappedProgram>();
  for (const program of context.existingPrograms ?? []) {
    if (program.university_id === context.source.university_id) {
      mappedPrograms.set(program.id, { name: program.raw_program_name, programId: program.id });
    }
  }
  const publishedDeadlineIds = new Set<string>();
  const publishDeadlines = (blockText: string, programIds: string[], cycleContext: string): void => {
    const inferredCycle = inferExplicitCycle(blockText)
      ?? inferExplicitCycle(cycleContext)
      ?? inferCycle(blockText)
      ?? inferCycle(cycleContext);
    const defaultYear = cycleYear(inferredCycle);
    const dates = parseDates(blockText, defaultYear);
    for (const [dateIndex, date] of dates.entries()) {
      const previousDate = dates[dateIndex - 1];
      const contextStart = previousDate
        ? Math.max(previousDate.index + previousDate.raw.length + 1, date.index - 110)
        : Math.max(0, date.index - 110);
      const before = blockText.slice(contextStart, date.index);
      const nearby = blockText.slice(Math.max(0, date.index - 80), date.index + date.raw.length + 60);
      const tentativeHeading = /\btentative\b[^.\n]{0,100}\b(?:admission|application|schedule)\b/i.test(blockText.slice(0, Math.max(300, date.index)));
      if (/\b(?:tentative|expected|to be announced|may be|proposed)\b/i.test(nearby) || tentativeHeading) continue;
      const type = inferDeadlineType(before);
      const cycle = inferExplicitCycle(blockText.slice(0, date.index + date.raw.length)) ?? inferredCycle;
      if (!type || !cycle) continue;
      for (const programId of programIds) {
        const id = stableId("deadline", programId, cycle, type, date.iso);
        if (publishedDeadlineIds.has(id)) continue;
        publishedDeadlineIds.add(id);
        result.deadlines.push({
          id,
          cycle_label: cycle,
          program_id: programId,
          type,
          date: date.iso,
          timezone: "Asia/Karachi",
          certainty: "official",
          derived_from: null,
          range_end: date.rangeEnd,
          trust: officialTrust(
            context.source,
            context.retrievedAt,
            context.contentHash,
            date.dateOnly ? "Official source states a date without a time; midnight Asia/Karachi is used only as a sortable timestamp." : undefined
          ),
        });
      }
    }
  };

  for (const candidate of uniqueCandidates.values()) {
    const normalized = normalizeProgramName(candidate.name);
    const degreeId = resolveDegreeId(candidate.name, context.aliases);
    const disciplineId = context.curriculumAliases
      ? resolveDisciplineId(candidate.name, context.curriculumAliases, context.curriculumDisciplines ?? [])
      : null;
    if (!degreeId && !disciplineId) {
      result.unmappedPrograms.push({
        id: stableId("unmapped", context.source.university_id, normalized),
        raw_name: candidate.name,
        university_id: context.source.university_id,
        campus_id: null,
        suggested_degree_id: null,
        status: "pending",
        reviewed_by: null,
        trust: reviewTrust(
          context.source,
          context.retrievedAt,
          context.contentHash,
          "Program name was found on an official page but has no unambiguous configured degree alias. It is excluded from public factual claims."
        ),
      });
      result.warnings.push(`Unmapped program held for review: ${candidate.name}`);
      continue;
    }

    const strippedName = stripDegreePrefix(normalized);
    const equivalentExisting = context.existingPrograms?.find(program => (
      program.university_id === context.source.university_id
      && (program.campus_id ?? null) === null
      && program.degree_id === degreeId
      && program.discipline_id === disciplineId
      && stripDegreePrefix(normalizeProgramName(program.raw_program_name)) === strippedName
    ));
    const programId = equivalentExisting?.id ?? stableId("program", context.source.university_id, degreeId ?? disciplineId!, normalized);
    const unambiguous = !candidate.ambiguousBlock;
    const durationYears = unambiguous ? candidate.blockText.match(/\b(?:program(?:me)?\s+)?duration\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i)
      ?? candidate.blockText.match(/\b(\d+(?:\.\d+)?)[- ]year\s+program(?:me)?\b/i) : null;
    const creditHours = unambiguous ? candidate.blockText.match(/\b(?:total\s+)?credit\s+hours?\s*[:=\-]\s*(\d+(?:\.\d+)?)\b/i)
      ?? candidate.blockText.match(/\b(\d+(?:\.\d+)?)\s+credit\s+hours?\b/i) : null;
    const programDetails = unambiguous ? extractUniversityProgramDetails({
      text: candidate.blockText,
      sourceUrl: context.source.url,
      verifiedAt: context.retrievedAt,
    }) : null;
    const examPattern = unambiguous ? extractExamPattern(candidate.blockText) : { academic_system: "unknown" as const, exam_components: [] };
    const fees = [...new Map([...(programDetails?.fees ?? []), ...perProgramFees].map(fee => (
      [`${fee.label.toLowerCase()}|${fee.amount}|${fee.currency ?? ""}|${fee.frequency}`, fee] as const
    ))).values()];
    const hasCourseFacts = Boolean(programDetails && (programDetails.courses.length > 0
      || programDetails.semester_count !== null || programDetails.course_count !== null));
    result.programOfferings.push({
      id: programId,
      university_id: context.source.university_id,
      campus_id: null,
      degree_id: degreeId,
      discipline_id: disciplineId,
      raw_program_name: candidate.name,
      shift: inferShift(candidate.blockText),
      admissions_status: inferAdmissionsStatus(candidate.blockText),
      recognition_status: "unknown",
      recognition_note: "HEC university recognition is separate from program-level accreditation.",
      accreditation: null,
      official_program_url: candidate.url,
      credit_hours: creditHours ? Number(creditHours[1]) : programDetails?.credit_hours ?? null,
      duration_years: durationYears ? Number(durationYears[1]) : programDetails?.duration_years ?? null,
      semester_count: hasCourseFacts ? programDetails?.semester_count ?? null : null,
      course_count: hasCourseFacts ? programDetails?.course_count ?? null : null,
      courses: programDetails?.courses.length ? programDetails.courses : undefined,
      course_details_source_url: hasCourseFacts ? context.source.url : null,
      course_details_last_verified: hasCourseFacts ? context.retrievedAt : null,
      fees: fees.length > 0 ? fees : undefined,
      academic_system: examPattern.academic_system === "unknown" && examPattern.exam_components.length === 0 ? null : examPattern.academic_system,
      exam_components: examPattern.exam_components.length > 0 ? examPattern.exam_components : undefined,
      exam_pattern_source_url: examPattern.academic_system !== "unknown" || examPattern.exam_components.length > 0 ? context.source.url : null,
      exam_pattern_last_verified: examPattern.academic_system !== "unknown" || examPattern.exam_components.length > 0 ? context.retrievedAt : null,
      last_seen_on_official_site: context.retrievedAt,
      trust: officialTrust(context.source, context.retrievedAt, context.contentHash),
    });

    mappedPrograms.set(programId, { name: candidate.name, programId });

    if (candidate.ambiguousBlock) {
      result.warnings.push(`Dates and cutoffs skipped for ${candidate.name}: the source block contains multiple programs`);
      continue;
    }

    publishDeadlines(candidate.blockText, [programId], candidate.cycleContext);

    const cycle = inferCycle(candidate.cycleContext);
    for (const merit of parseClosingMerits(candidate.blockText)) {
      const before = candidate.blockText.slice(Math.max(0, merit.index - 160), merit.index);
      const seatType = inferSeatType(before);
      const listRound = inferListRound(before);
      if (!cycle || !seatType || !listRound) {
        result.warnings.push(`Cutoff skipped for ${candidate.name}: cycle, seat type, and merit-list round are all required`);
        continue;
      }
      const record: MeritWithKey = {
        id: stableId("merit", programId, cycle, listRound, seatType),
        program_id: programId,
        cycle_label: cycle,
        list_round: listRound,
        seat_type: seatType,
        closing_aggregate: merit.value,
        scale_max: merit.scaleMax,
        formula_ref: null,
        source_url: context.source.url,
        snapshot_ref: context.contentHash,
        trust: officialTrust(context.source, context.retrievedAt, context.contentHash),
      };
      result.meritRecords.push(record);
    }
  }

  if (context.html) {
    const deadlineContext = pageLevelContext(context);
    for (const block of collectDeadlineBlocks(context)) {
      const programIds = programsForDeadlineBlock(block, [...mappedPrograms.values()], deadlineContext);
      if (programIds.length === 0) continue;
      publishDeadlines(block, programIds, deadlineContext);
    }
  }

  if (collected.length === 0 && mappedPrograms.size === 0) result.warnings.push("No unambiguous program names were extracted from the admissions source");
  return result;
}
