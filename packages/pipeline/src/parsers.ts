const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_PATTERN = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";

export interface ParsedDate {
  raw: string;
  index: number;
  iso: string;
  rangeEnd: string | null;
  dateOnly: boolean;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function karachiTimestamp(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) return null;
  return new Date(Date.UTC(year, month - 1, day, hour - 5, minute, second)).toISOString();
}

function clock(text: string | undefined): { hour: number; minute: number; second: number; dateOnly: boolean } {
  if (!text) return { hour: 0, minute: 0, second: 0, dateOnly: true };
  const match = text.match(/(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return { hour: 0, minute: 0, second: 0, dateOnly: true };
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const second = Number(match[3] ?? 0);
  if (match[4]?.toLowerCase() === "pm" && hour < 12) hour += 12;
  if (match[4]?.toLowerCase() === "am" && hour === 12) hour = 0;
  return { hour, minute, second, dateOnly: false };
}

export function parseDates(text: string, defaultYear: number | null = null): ParsedDate[] {
  const results: ParsedDate[] = [];
  const rangePattern = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_PATTERN})\\s*[-–]\\s*(\\d{1,2})\\s+(${MONTH_PATTERN})\\s+(\\d{4})\\b`, "gi");
  const coveredRanges: Array<[number, number]> = [];

  for (const match of text.matchAll(rangePattern)) {
    const startMonth = MONTHS[match[2].toLowerCase()];
    const endMonth = MONTHS[match[4].toLowerCase()];
    const year = Number(match[5]);
    const iso = karachiTimestamp(year, startMonth, Number(match[1]));
    const end = karachiTimestamp(year, endMonth, Number(match[3]));
    if (!iso || !end || Date.parse(end) < Date.parse(iso)) continue;
    results.push({ raw: match[0], index: match.index ?? 0, iso, rangeEnd: end, dateOnly: true });
    coveredRanges.push([match.index ?? 0, (match.index ?? 0) + match[0].length]);
  }

  if (defaultYear !== null && defaultYear >= 2000 && defaultYear <= 2100) {
    const noYearRangePattern = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_PATTERN})(?:\\s*\\([A-Za-z]{3,9}\\))?\\s*[-–]\\s*(\\d{1,2})\\s+(${MONTH_PATTERN})(?:\\s*\\([A-Za-z]{3,9}\\))?(?![A-Za-z])(?!\\s*,?\\s*\\d{4})`, "gi");
    for (const match of text.matchAll(noYearRangePattern)) {
      const iso = karachiTimestamp(defaultYear, MONTHS[match[2].toLowerCase()], Number(match[1]));
      const end = karachiTimestamp(defaultYear, MONTHS[match[4].toLowerCase()], Number(match[3]));
      if (!iso || !end || Date.parse(end) < Date.parse(iso)) continue;
      results.push({ raw: match[0], index: match.index ?? 0, iso, rangeEnd: end, dateOnly: true });
    }

    const monthFirstNoYearRangePattern = new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:\\s*\\([A-Za-z]{3,9}\\))?\\s*[-–]\\s*(${MONTH_PATTERN})\\s+(\\d{1,2})(?:\\s*\\([A-Za-z]{3,9}\\))?(?![A-Za-z])(?!\\s*,?\\s*\\d{4})`, "gi");
    for (const match of text.matchAll(monthFirstNoYearRangePattern)) {
      const iso = karachiTimestamp(defaultYear, MONTHS[match[1].toLowerCase()], Number(match[2]));
      const end = karachiTimestamp(defaultYear, MONTHS[match[3].toLowerCase()], Number(match[4]));
      if (!iso || !end || Date.parse(end) < Date.parse(iso)) continue;
      results.push({ raw: match[0], index: match.index ?? 0, iso, rangeEnd: end, dateOnly: true });
    }
  }

  const hyphenatedPattern = new RegExp(`\\b(\\d{1,2})[-/](${MONTH_PATTERN})[-/](\\d{4})\\b`, "gi");
  for (const match of text.matchAll(hyphenatedPattern)) {
    const iso = karachiTimestamp(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1]));
    if (iso) results.push({ raw: match[0], index: match.index ?? 0, iso, rangeEnd: null, dateOnly: true });
  }

  const numericPattern = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g;
  for (const match of text.matchAll(numericPattern)) {
    const iso = karachiTimestamp(Number(match[3]), Number(match[2]), Number(match[1]));
    if (iso) results.push({ raw: match[0], index: match.index ?? 0, iso, rangeEnd: null, dateOnly: true });
  }

  const isoPattern = /\b(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(Z|[+-]\d{2}:?\d{2}))?)?\b/g;
  for (const match of text.matchAll(isoPattern)) {
    const index = match.index ?? 0;
    if (coveredRanges.some(([start, end]) => index >= start && index < end)) continue;
    const time = clock(match[4] ? `${match[4]}:${match[5]}${match[6] ? `:${match[6]}` : ""}` : undefined);
    let iso: string | null;
    if (match[7]) {
      const parsed = new Date(`${match[1]}-${match[2]}-${match[3]}T${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}:${String(time.second).padStart(2, "0")}${match[7]}`);
      iso = Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
      const day = Number(match[3]);
      if (day < 1 || day > daysInMonth(Number(match[1]), Number(match[2]))) iso = null;
    } else {
      iso = karachiTimestamp(Number(match[1]), Number(match[2]), Number(match[3]), time.hour, time.minute, time.second);
    }
    if (iso) results.push({ raw: match[0], index, iso, rangeEnd: null, dateOnly: time.dateOnly });
  }

  const dayFirstPattern = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_PATTERN})\\s+(\\d{4})(?:,?\\s+(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?)?\\b`, "gi");
  for (const match of text.matchAll(dayFirstPattern)) {
    const index = match.index ?? 0;
    if (coveredRanges.some(([start, end]) => index >= start && index < end)) continue;
    const time = clock(match[4] ? `${match[4]}:${match[5] ?? "00"} ${match[6] ?? ""}` : undefined);
    const iso = karachiTimestamp(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1]), time.hour, time.minute, time.second);
    if (iso) results.push({ raw: match[0], index, iso, rangeEnd: null, dateOnly: time.dateOnly });
  }

  const monthFirstPattern = new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2}),?\\s+(\\d{4})(?:,?\\s+(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?)?\\b`, "gi");
  for (const match of text.matchAll(monthFirstPattern)) {
    const index = match.index ?? 0;
    const time = clock(match[4] ? `${match[4]}:${match[5] ?? "00"} ${match[6] ?? ""}` : undefined);
    const iso = karachiTimestamp(Number(match[3]), MONTHS[match[1].toLowerCase()], Number(match[2]), time.hour, time.minute, time.second);
    if (iso) results.push({ raw: match[0], index, iso, rangeEnd: null, dateOnly: time.dateOnly });
  }

  return results.sort((a, b) => a.index - b.index);
}

export interface MeritCandidate {
  raw: string;
  index: number;
  value: number;
  scaleMax: number;
}

export function parseClosingMerits(text: string): MeritCandidate[] {
  const label = "(?:closing\\s+(?:merit|aggregate)|minimum\\s+(?:aggregate|merit))";
  const patterns = [
    new RegExp(`${label}[\\s:–-]{0,30}(\\d{1,3}(?:\\.\\d{1,2})?)\\s*(?:/|out\\s+of)\\s*(\\d{1,4})\\b`, "gi"),
    new RegExp(`${label}\\s*(?:/|out\\s+of)\\s*(\\d{1,4})\\s*(?:is|:|=)?\\s*(\\d{1,3}(?:\\.\\d{1,2})?)\\b`, "gi"),
  ];
  const results: MeritCandidate[] = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const scaleFirst = pattern === patterns[1];
      const value = Number(scaleFirst ? match[2] : match[1]);
      const scaleMax = Number(scaleFirst ? match[1] : match[2]);
      if (value > 0 && value <= scaleMax && scaleMax <= 1000) {
        results.push({ raw: match[0], index: match.index ?? 0, value, scaleMax });
      }
    }
  }
  return results.sort((a, b) => a.index - b.index);
}

export function inferExplicitCycle(text: string): string | null {
  const cyclePrefix = "\\b(?:admissions?|admission|intake|session|semester|cycle)\\s*(?:for\\s+|of\\s+|[:=-]\\s*)?";
  const candidates: Array<{ index: number; priority: number; value: string }> = [];
  const seasonalValue = (term: string, year: string): string => (
    `${term[0].toUpperCase()}${term.slice(1).toLowerCase()} ${year}`
  );

  for (const match of text.matchAll(new RegExp(`${cyclePrefix}(fall|autumn|spring|summer)\\s+(20\\d{2})\\b`, "gi"))) {
    candidates.push({ index: match.index ?? 0, priority: 3, value: seasonalValue(match[1], match[2]) });
  }
  for (const match of text.matchAll(new RegExp(`${cyclePrefix}(20\\d{2})\\b`, "gi"))) {
    candidates.push({ index: match.index ?? 0, priority: 2, value: match[1] });
  }
  for (const match of text.matchAll(/\b(fall|autumn|spring|summer)\s+(20\d{2})\b/gi)) {
    candidates.push({ index: match.index ?? 0, priority: 1, value: seasonalValue(match[1], match[2]) });
  }

  candidates.sort((left, right) => left.index - right.index || right.priority - left.priority);
  return candidates[0]?.value ?? null;
}

export function inferCycle(text: string): string | null {
  const explicit = inferExplicitCycle(text);
  if (explicit) return explicit;
  const years = [...text.matchAll(/\b(20\d{2})\b/g)];
  if (years.length > 0) return years[years.length - 1][1];
  return null;
}
