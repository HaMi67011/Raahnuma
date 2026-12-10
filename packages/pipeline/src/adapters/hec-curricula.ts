import * as cheerio from "cheerio";
import type { CurriculumDiscipline } from "@raahnuma/schema";
import type { AdapterContext, AdapterResult } from "../types";
import { emptyAdapterResult } from "../types";
import { officialTrust, slugify } from "../trust";
import { assertOfficialUrl } from "../robots";
import { canonicalizeCurriculumDisciplines } from "../curriculum-identity";

const REVISION = /^CURRICULA REVISED IN\s+(\d{4})-(\d{2,4})$/i;
const LEVEL_TOKENS = new Set([
  "ad", "bs", "bfa", "mfa", "bsc", "bsn", "msn", "bsm", "bba", "ms", "msc", "mba", "mphil", "m.phil",
  "m.arch", "llb", "l.l.b", "pharm.d", "phd", "post rn", "bs programs",
]);

function isDraftCurriculum(url: string | null, text: string): boolean {
  if (/\[Draft\]/i.test(text)) return true;
  if (!url) return false;
  try {
    return /(?:^|[\s/_()\[\]-])draft(?:[\s/_()\[\]-]|$)/i.test(decodeURIComponent(url));
  } catch {
    return /(?:^|[\s/_()\[\]-])draft(?:[\s/_()\[\]-]|$)/i.test(url);
  }
}

function normalizeDegreeLevel(token: string): string {
  const normalized = token.toLowerCase();
  if (normalized === "bs programs") return "BS";
  if (normalized === "m.phil" || normalized === "mphil") return "MPhil";
  if (normalized === "l.l.b") return "LLB";
  if (normalized === "m.arch") return "M.Arch";
  if (normalized === "pharm.d") return "Pharm.D";
  return token.toUpperCase();
}

function extractDegreeLevels(text: string): { name: string; levels: string[] } {
  const match = text.match(/\s*\(([^()]*)\)\s*$/);
  if (!match) return { name: text.trim(), levels: [] };
  const tokens = match[1].split(/\s*(?:\/|,|\||\band\b)\s*/i).map(token => token.trim()).filter(Boolean);
  const explicit = tokens.filter(token => LEVEL_TOKENS.has(token.toLowerCase())).map(normalizeDegreeLevel);
  const allExplicit = tokens.length > 0 && tokens.every(token => LEVEL_TOKENS.has(token.toLowerCase()));
  return {
    name: (allExplicit ? text.slice(0, match.index) : text).trim(),
    levels: [...new Set(explicit)],
  };
}

function plausibleDiscipline(value: string): boolean {
  const name = value.replace(/\s*\[Draft\]\s*/gi, "").trim();
  const abbreviation = /^(?:[A-Za-z]\.){2,}[A-Za-z]?\.?$/.test(name);
  return name.length > 2
    && name.length <= 140
    && (!/[.!?]$/.test(name) || abbreviation)
    && !/^(?:page content|revised curriculum|introduction|framework|skills catalogue|services|universities)$/i.test(name);
}

export function adaptHecCurricula(context: AdapterContext): AdapterResult {
  const result = emptyAdapterResult();
  if (!context.html) {
    result.warnings.push("HEC curriculum extraction requires HTML");
    return result;
  }

  const $ = cheerio.load(context.html);
  const root = $(context.source.selectors.content ?? "body").first();
  const records = new Map<string, CurriculumDiscipline>();
  let revisionYear: number | null = null;
  let processed = 0;

  const addDiscipline = (rawText: string, href?: string): void => {
    const text = rawText.replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();
    if (!revisionYear || !plausibleDiscipline(text)) return;
    const { name, levels } = extractDegreeLevels(text);
    const cleanName = name.replace(/\s*\[Draft\]\s*/gi, "").trim();
    if (!plausibleDiscipline(cleanName)) return;

    let curriculumUrl: string | null = null;
    if (href) {
      try {
        curriculumUrl = assertOfficialUrl(new URL(href, context.source.url).toString(), context.source.allowed_hosts).toString();
      } catch {
        result.warnings.push(`Skipped a non-official curriculum link for ${cleanName}`);
        return;
      }
    }

    const id = `curr_${slugify(cleanName)}`;
    const existing = records.get(id);
    const draft = isDraftCurriculum(curriculumUrl, text);
    const candidate: CurriculumDiscipline = {
      id,
      name: cleanName,
      revision_year: revisionYear,
      degree_levels: levels,
      curriculum_url: curriculumUrl,
      draft,
      trust: officialTrust(
        context.source,
        context.retrievedAt,
        context.contentHash,
        levels.length === 0 ? "HEC lists this discipline without explicit degree levels on the catalog page." : undefined
      ),
    };
    processed += 1;
    if (existing) {
      const existingRevision = existing.revision_year ?? -1;
      const candidateRevision = candidate.revision_year ?? -1;
      const existingIsBetter = existingRevision > candidateRevision
        || (existingRevision === candidateRevision && !existing.draft && candidate.draft)
        || (existingRevision === candidateRevision && existing.draft === candidate.draft && existing.degree_levels.length > candidate.degree_levels.length)
        || (existingRevision === candidateRevision && existing.draft === candidate.draft
          && existing.degree_levels.length === candidate.degree_levels.length && Boolean(existing.curriculum_url) && !candidate.curriculum_url);
      if (existingIsBetter) return;
    }
    records.set(id, candidate);
  };

  root.find("*").each((_index, element) => {
    const node = $(element);
    const tag = element.type === "tag" ? element.tagName.toLowerCase() : "";
    const text = node.text().replace(/\s+/g, " ").trim();
    const revision = text.match(REVISION);
    if (revision) {
      revisionYear = Number(revision[1]);
      return;
    }
    if (!revisionYear) return;

    if (tag === "a") {
      addDiscipline(text, node.attr("href"));
    } else if ((tag === "td" || tag === "th") && node.find("a").length === 0) {
      addDiscipline(text);
    } else if ((tag === "p" || tag === "li") && node.parents("table").length === 0 && node.find("a, p, li, table").length === 0) {
      addDiscipline(text);
    }
  });

  const exactRecords = [...records.values()];
  result.curriculumDisciplines = context.curriculumAliases
    ? canonicalizeCurriculumDisciplines(exactRecords, context.curriculumAliases)
    : exactRecords;
  if (result.curriculumDisciplines.length === 0) {
    result.warnings.push("No HEC curriculum disciplines matched the configured structure");
  } else if (processed > exactRecords.length) {
    result.warnings.push("Duplicate curriculum names were consolidated to their newest revision");
  } else if (result.curriculumDisciplines.length < exactRecords.length) {
    result.warnings.push("Equivalent HEC curriculum names were consolidated to their latest canonical revision");
  }
  return result;
}
