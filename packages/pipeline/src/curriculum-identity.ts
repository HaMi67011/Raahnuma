import { readFileSync } from "node:fs";
import type { CurriculumDiscipline } from "@raahnuma/schema";
import { stripDegreePrefix } from "./aliases";
import { slugify } from "./trust";

export interface CurriculumAliasGroup {
  canonical_key: string;
  canonical_name: string;
  aliases: string[];
}

export interface CurriculumAliasConfig {
  version: number;
  groups: CurriculumAliasGroup[];
}

export function normalizeCurriculumName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/^(?:curriculum of|curriculum for|revised curriculum of)\s+/, "")
    .replace(/\s+curriculum$/, "")
    .replace(/\b(relations|sciences|systems|studies)$/g, match => match.slice(0, -1))
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function loadCurriculumAliases(filePath: string): CurriculumAliasConfig {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Curriculum alias configuration must be an object");
  }
  const { version, groups } = parsed as { version?: unknown; groups?: unknown };
  if (!Number.isInteger(version) || Number(version) < 1 || !Array.isArray(groups)) {
    throw new Error("Curriculum alias configuration requires a positive version and groups array");
  }

  const keys = new Set<string>();
  const aliases = new Map<string, string>();
  const validated: CurriculumAliasGroup[] = [];
  for (const entry of groups) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid curriculum alias group");
    const { canonical_key: canonicalKey, canonical_name: canonicalName, aliases: rawAliases } = entry as {
      canonical_key?: unknown;
      canonical_name?: unknown;
      aliases?: unknown;
    };
    if (typeof canonicalKey !== "string" || !/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(canonicalKey)) {
      throw new Error("Curriculum canonical keys must use lowercase snake_case");
    }
    if (typeof canonicalName !== "string" || !canonicalName.trim() || !Array.isArray(rawAliases)) {
      throw new Error(`Invalid curriculum alias group: ${canonicalKey}`);
    }
    if (keys.has(canonicalKey)) throw new Error(`Duplicate curriculum canonical key: ${canonicalKey}`);
    keys.add(canonicalKey);

    const groupAliases = [...new Set(rawAliases.map(alias => {
      if (typeof alias !== "string" || !alias.trim()) throw new Error(`Invalid alias in curriculum group: ${canonicalKey}`);
      return alias.trim();
    }))];
    if (!groupAliases.some(alias => normalizeCurriculumName(alias) === normalizeCurriculumName(canonicalName))) {
      groupAliases.push(canonicalName);
    }
    for (const alias of groupAliases) {
      const normalized = normalizeCurriculumName(alias);
      const existing = aliases.get(normalized);
      if (existing && existing !== canonicalKey) throw new Error(`Ambiguous curriculum alias: ${alias}`);
      aliases.set(normalized, canonicalKey);
    }
    validated.push({ canonical_key: canonicalKey, canonical_name: canonicalName, aliases: groupAliases });
  }
  return { version: Number(version), groups: validated };
}

export function resolveCurriculumDisciplineKey(value: string, config: CurriculumAliasConfig): string | null {
  const aliasMap = buildCurriculumAliasMap(config);
  const normalized = normalizeCurriculumName(value);
  return aliasMap.get(normalized)?.canonical_key
    ?? aliasMap.get(normalizeCurriculumName(stripDegreePrefix(value)))?.canonical_key
    ?? null;
}

export function resolveDisciplineId(
  value: string,
  config: CurriculumAliasConfig,
  disciplines: readonly CurriculumDiscipline[]
): string | null {
  const key = resolveCurriculumDisciplineKey(value, config);
  const normalized = normalizeCurriculumName(stripDegreePrefix(value));
  const configured = key === null ? undefined : disciplines.find(discipline => (
    discipline.canonical_key === key || discipline.id === `curr_${key}`
  ));
  return configured?.id ?? disciplines.find(discipline => (
    normalizeCurriculumName(discipline.name) === normalized
    || discipline.aliases?.some(alias => normalizeCurriculumName(alias) === normalized)
  ))?.id ?? null;
}

export function buildCurriculumAliasMap(config: CurriculumAliasConfig): Map<string, CurriculumAliasGroup> {
  const result = new Map<string, CurriculumAliasGroup>();
  for (const group of config.groups) {
    for (const alias of group.aliases) result.set(normalizeCurriculumName(alias), group);
  }
  return result;
}

function revisionValue(record: CurriculumDiscipline): number {
  return record.revision_year ?? -1;
}

function preferLatest(left: CurriculumDiscipline, right: CurriculumDiscipline): number {
  const revisionDifference = revisionValue(right) - revisionValue(left);
  if (revisionDifference !== 0) return revisionDifference;
  if (left.draft !== right.draft) return left.draft ? 1 : -1;
  const levelDifference = right.degree_levels.length - left.degree_levels.length;
  if (levelDifference !== 0) return levelDifference;
  if (Boolean(left.curriculum_url) !== Boolean(right.curriculum_url)) return left.curriculum_url ? -1 : 1;
  return left.name.localeCompare(right.name);
}

export function canonicalizeCurriculumDisciplines(
  records: CurriculumDiscipline[],
  config: CurriculumAliasConfig
): CurriculumDiscipline[] {
  const aliasMap = buildCurriculumAliasMap(config);
  const groups = new Map<string, CurriculumDiscipline[]>();

  for (const record of records) {
    const group = aliasMap.get(normalizeCurriculumName(record.name));
    const canonicalKey = group?.canonical_key ?? record.canonical_key ?? slugify(record.name);
    const existing = groups.get(canonicalKey) ?? [];
    existing.push(record);
    groups.set(canonicalKey, existing);
  }

  return [...groups.entries()].map(([canonicalKey, entries]) => {
    const sorted = [...entries].sort(preferLatest);
    const selected = sorted[0];
    const configured = aliasMap.get(normalizeCurriculumName(selected.name));
    const aliases = [...new Set([
      ...(configured?.aliases ?? []),
      ...entries.flatMap(entry => entry.aliases ?? []),
      ...entries.map(entry => entry.name),
      selected.name,
    ])].sort((left, right) => left.localeCompare(right));
    const revisionHistory = [...new Map(sorted.flatMap(entry => (
      entry.revision_history?.length ? entry.revision_history : [{
        name: entry.name,
        revision_year: entry.revision_year,
        curriculum_url: entry.curriculum_url,
        draft: entry.draft,
      }]
    )).map(revision => [`${revision.name}|${revision.revision_year ?? ""}|${revision.curriculum_url ?? ""}|${revision.draft}`, revision])).values()];

    return {
      ...selected,
      id: `curr_${canonicalKey}`,
      name: configured?.canonical_name ?? selected.name,
      canonical_key: canonicalKey,
      aliases,
      revision_history: revisionHistory,
    };
  }).sort((left, right) => left.name.localeCompare(right.name));
}
