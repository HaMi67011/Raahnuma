import { readFileSync } from "node:fs";

const DEGREE_PREFIX = /^(?:bs|bsc|b\.sc|b s|bachelor of science|be|b\.e|b e|bachelor of engineering|bachelor of|bba|b\.b\.a|bcs|btech|b\.tech|msc|m\.sc|ms|m s|master of science|master of|ma|m\.a|m a|mba|m\.b\.a|phd|ph d|mphil|m\.phil|m phil|doctor of|associate degree in)\s+(?:in\s+)?/i;
const POSTGRADUATE_PREFIX = /^(?:msc|m sc|ms|m s|master of|ma|m a|mba|m b a|med|m ed|meng|m eng|mtech|m tech|mphil|m phil|phd|ph d|doctor of)\b/;

export function normalizeProgramName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\((?:\s*hons?\s*|\s*honours\s*)\)/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function loadDegreeAliases(filePath: string, validDegreeIds: ReadonlySet<string>): Map<string, string> {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Degree alias configuration must be an object");
  }
  const aliases = (parsed as { aliases?: unknown }).aliases;
  if (!Array.isArray(aliases)) throw new Error("Degree alias configuration requires an aliases array");

  const result = new Map<string, string>();
  for (const entry of aliases) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid degree alias entry");
    const { alias, degree_id: degreeId } = entry as { alias?: unknown; degree_id?: unknown };
    if (typeof alias !== "string" || typeof degreeId !== "string" || !alias.trim() || !validDegreeIds.has(degreeId)) {
      throw new Error("Degree aliases must reference an existing degree ID");
    }
    const normalized = normalizeProgramName(alias);
    const existing = result.get(normalized);
    if (existing && existing !== degreeId) throw new Error(`Ambiguous degree alias: ${alias}`);
    result.set(normalized, degreeId);
    const withoutPrefix = normalized.replace(DEGREE_PREFIX, "").trim();
    if (withoutPrefix) {
      const strippedExisting = result.get(withoutPrefix);
      if (strippedExisting && strippedExisting !== degreeId) throw new Error(`Ambiguous degree alias: ${alias}`);
      result.set(withoutPrefix, degreeId);
    }
  }
  return result;
}

export function stripDegreePrefix(value: string): string {
  return normalizeProgramName(value).replace(DEGREE_PREFIX, "").trim();
}

export function looksLikeProgramName(value: string): boolean {
  const normalized = normalizeProgramName(value);
  return /^(?:bs|bsc|b sc|bachelor of science|be|b e|bachelor of engineering|bachelor of|bba|bcs|btech|msc|m sc|ms|m s|master of science|master of|ma|m a|mba|phd|mphil|m phil|doctor of|associate degree)\b/.test(normalized)
    && normalized.replace(DEGREE_PREFIX, "").length > 1;
}

export function isPostgraduateProgramName(value: string): boolean {
  return POSTGRADUATE_PREFIX.test(normalizeProgramName(value));
}

export function resolveDegreeId(value: string, aliases: ReadonlyMap<string, string>): string | null {
  const normalized = normalizeProgramName(value);
  const direct = aliases.get(normalized);
  if (direct) return direct;
  if (isPostgraduateProgramName(normalized)) return null;
  const withoutPrefix = stripDegreePrefix(normalized);
  return withoutPrefix ? aliases.get(withoutPrefix) ?? null : null;
}
