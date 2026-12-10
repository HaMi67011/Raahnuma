import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as cheerio from "cheerio";
import {
  SourceRegistryEntrySchema,
  UniversityWebsiteRecordSchema,
  UniversityWebsiteRegistrySchema,
  type CurriculumDetail,
  type Deadline,
  type ProgramOffering,
  type SourceRegistryEntry,
  type University,
  type UniversityWebsiteRecord,
  type UniversityWebsiteRegistry,
} from "@raahnuma/schema";
import { adaptUniversityAdmissions } from "./adapters/university-admissions";
import { loadDegreeAliases, normalizeProgramName, stripDegreePrefix } from "./aliases";
import { loadCurriculumAliases, type CurriculumAliasConfig } from "./curriculum-identity";
import { readGeneratedCatalog } from "./catalog-validation";
import { parseCurriculumText } from "./curriculum-documents";
import {
  resolveDatabasePath,
  syncCatalogToLocalDb,
  syncCatalogToSupabase,
  syncUniversityWebsiteRecordsToLocalDb,
} from "./db";
import { extractDocumentText, hashContent, sanitizeHtml } from "./normalization";
import { assertOfficialUrl, robotsAllows } from "./robots";
import { loadSourceRegistry, SCHEDULE_INTERVAL_MS } from "./source-check";
import { officialTrust, stableId } from "./trust";
import type { PublishedCatalog } from "./types";
import {
  applyUniversityProgramDetails,
  extractProgramFees,
  extractUniversityProgramDetails,
} from "./university-program-details";

const USER_AGENT = "RaahnumaSourceBot/1.0 (+https://raahnuma.pk; annual university catalog refresh)";
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const ONE_YEAR_MS = SCHEDULE_INTERVAL_MS.yearly;

const ADMISSIONS_HINT = /\b(?:admissions?|admission[-_ ]?schedule|important[-_ ]?dates?|dates?[-_ ]?to[-_ ]?remember|apply[-_ ]?now|how[-_ ]?to[-_ ]?apply|admission[-_ ]?calendar)\b/i;
const PROGRAMS_HINT = /\b(?:programs?|programmes?|undergraduate|bachelor|degree[-_ ]?programs?|academics?|faculties?|departments?|programoffered|study[-_ ]?programs?|schools?)\b/i;
const FEES_HINT = /\b(?:fee[-_ ]?structure|fees?|tuition|financial[-_ ]?matters?|fee[-_ ]?schedule|dues|charges?)\b/i;
const COURSES_HINT = /\b(?:course[-_ ]?details?|courses?|curriculum|curricula|scheme[-_ ]?of[-_ ]?stud|study[-_ ]?plan|roadmap|road[-_ ]?map|syllabus|program[-_ ]?structure|course[-_ ]?outline|bs[-_( ]?(?:cs|se|ai|ds|cy|ee|ce|me|bba|af|it|math|phy)|program\/)\b/i;
const ACADEMICS_HINT = /\b(?:examination[-_ ]?policy|exam[-_ ]?policy|academic[-_ ]?regulations?|grading[-_ ]?system|semester[-_ ]?system|assessment[-_ ]?policy|academic[-_ ]?rules?)\b/i;
const SKIP_HREF = /\.(?:jpg|jpeg|png|gif|webp|svg|ico|css|js|mp4|mp3|zip|rar|7z|exe|woff2?|ttf|eot)(?:$|\?)|(?:facebook|twitter|instagram|linkedin|youtube|whatsapp|tiktok|mailto:|tel:|javascript:|#)/i;
const BOT_BLOCK_PATTERNS = /just a moment\.\.\.|checking your browser|cf-browser-verification|captcha|access denied|attention required!\s*\|\s*cloudflare/i;

export interface AnnualScrapeOptions {
  dataDir: string;
  force?: boolean;
  retryUnreachable?: boolean;
  universityIds?: string[];
  maxUniversities?: number;
  concurrency?: number;
  refreshHecCurricula?: boolean;
  syncSupabase?: boolean;
  now?: () => Date;
  onProgress?: (message: string) => void;
}

export interface AnnualScrapeReport {
  totalUniversities: number;
  dueUniversities: number;
  skippedFresh: number;
  scrapedCount: number;
  partialCount: number;
  unreachableCount: number;
  robotsDeniedCount: number;
  programsAddedOrUpdated: number;
  offeringsWithCourses: number;
  offeringsWithFees: number;
  deadlinesTotal: number;
  hecCurriculaUpdated: number;
  registryPath: string;
}

export function extractRegistrableHost(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/^www\./, "");
  const parts = lower.split(".").filter(Boolean);
  if (parts.length <= 2) return lower;
  const lastTwo = parts.slice(-2).join(".");
  const multiPartTlds = new Set(["edu.pk", "org.pk", "gov.pk", "ac.pk", "com.pk", "net.pk", "ac.uk", "edu.au", "co.uk", "edu.sa"]);
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

function normalizeHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    parsed.protocol = "https:";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function uniqueSorted(values: string[], limit?: number): string[] {
  const set = new Set<string>();
  for (const val of values) {
    if (val) set.add(val);
  }
  const arr = [...set].sort();
  return typeof limit === "number" ? arr.slice(0, limit) : arr;
}

export function isUniversityRecordDue(
  record: UniversityWebsiteRecord,
  now: Date,
  options: { force?: boolean; retryUnreachable?: boolean } = {}
): boolean {
  if (options.force) return true;
  if (!record.last_scraped_at) return true;
  if (options.retryUnreachable && record.scrape_status === "unreachable") return true;
  const lastMs = Date.parse(record.last_scraped_at);
  if (!Number.isFinite(lastMs)) return true;
  const interval = SCHEDULE_INTERVAL_MS[record.scrape_schedule] ?? ONE_YEAR_MS;
  return (now.getTime() - lastMs) >= interval;
}

export function getWebsiteRegistryPath(dataDir: string): string {
  return join(dataDir, "university-website-records.json");
}

export function loadOrInitUniversityWebsiteRegistry(
  dataDir: string,
  catalog: PublishedCatalog,
  now: Date
): UniversityWebsiteRegistry {
  const registryPath = getWebsiteRegistryPath(dataDir);
  const existingById = new Map<string, UniversityWebsiteRecord>();

  if (existsSync(registryPath)) {
    try {
      const parsed = UniversityWebsiteRegistrySchema.parse(JSON.parse(readFileSync(registryPath, "utf8")));
      for (const rec of parsed.records) {
        existingById.set(rec.university_id, rec);
      }
    } catch {
      // Rebuild cleanly from catalog if file is invalid
    }
  }

  // Collect all already-known official sources per university from static registry + university-sources.json
  const staticSources = existsSync(join(dataDir, "source-registry.json"))
    ? loadSourceRegistry(join(dataDir, "source-registry.json")).sources
    : [];
  const allSources = [...staticSources, ...(catalog.universitySources?.sources ?? [])];
  const sourcesByUni = new Map<string, SourceRegistryEntry[]>();
  for (const src of allSources) {
    if (!src.university_id) continue;
    const list = sourcesByUni.get(src.university_id) ?? [];
    list.push(src);
    sourcesByUni.set(src.university_id, list);
  }

  const offeringsByUni = new Map<string, ProgramOffering[]>();
  for (const o of catalog.programOfferings) {
    const list = offeringsByUni.get(o.university_id) ?? [];
    list.push(o);
    offeringsByUni.set(o.university_id, list);
  }

  const records: UniversityWebsiteRecord[] = catalog.universities.map(uni => {
    const existing = existingById.get(uni.id);
    const hecHttps = normalizeHttpsUrl(uni.website_url);
    const resolvedUrl = existing?.resolved_website_url ?? hecHttps;
    const hostSet = new Set<string>(existing?.allowed_hosts ?? []);
    if (resolvedUrl) {
      const host = new URL(resolvedUrl).hostname;
      hostSet.add(host);
      hostSet.add(extractRegistrableHost(host));
    }
    const uniSources = sourcesByUni.get(uni.id) ?? [];
    const admissions = new Set<string>(existing?.discovered_urls.admissions ?? []);
    const programs = new Set<string>(existing?.discovered_urls.programs ?? []);
    const fees = new Set<string>(existing?.discovered_urls.fees ?? []);
    const courses = new Set<string>(existing?.discovered_urls.courses ?? []);
    const academics = new Set<string>(existing?.discovered_urls.academics ?? []);

    if (uni.admissions_url) {
      const norm = normalizeHttpsUrl(uni.admissions_url);
      if (norm && norm !== resolvedUrl) admissions.add(norm);
    }

    for (const src of uniSources) {
      for (const h of src.allowed_hosts) hostSet.add(h);
      const u = normalizeHttpsUrl(src.url);
      if (!u || u === resolvedUrl) continue;
      if (src.source_type === "university_admissions") admissions.add(u);
      else if (src.source_type === "university_fees") fees.add(u);
      else if (src.source_type === "university_academics") academics.add(u);
      else if (src.source_type === "university_programs") {
        if (COURSES_HINT.test(u)) courses.add(u);
        else programs.add(u);
      }
    }

    const uniOfferings = offeringsByUni.get(uni.id) ?? [];
    const offeringIds = new Set(uniOfferings.map(o => o.id));
    const deadlinesCount = catalog.deadlines.filter(d => offeringIds.has(d.program_id)).length;

    return UniversityWebsiteRecordSchema.parse({
      university_id: uni.id,
      university_name: uni.name,
      city: uni.city,
      province: uni.province,
      sector: uni.sector,
      hec_profile_url: uni.hec_profile_url ?? null,
      hec_website_url: uni.website_url ?? null,
      resolved_website_url: resolvedUrl,
      allowed_hosts: [...hostSet].sort(),
      discovered_urls: {
        admissions: uniqueSorted([...admissions], 8),
        programs: uniqueSorted([...programs], 12),
        fees: uniqueSorted([...fees], 8),
        courses: uniqueSorted([...courses], 20),
        academics: uniqueSorted([...academics], 6),
      },
      scrape_schedule: existing?.scrape_schedule ?? "yearly",
      last_scraped_at: existing?.last_scraped_at ?? null,
      next_refresh_at: existing?.next_refresh_at ?? null,
      scrape_status: existing?.scrape_status ?? (resolvedUrl ? "pending" : "unreachable"),
      http_status: existing?.http_status ?? null,
      error: existing?.error ?? (resolvedUrl ? null : "No official website URL listed by HEC"),
      extracted_summary: {
        programs_count: uniOfferings.length,
        offerings_with_courses: uniOfferings.filter(o => (o.courses?.length ?? 0) > 0).length,
        offerings_with_fees: uniOfferings.filter(o => (o.fees?.length ?? 0) > 0).length,
        total_courses: uniOfferings.reduce((acc, o) => acc + (o.courses?.length ?? 0), 0),
        total_fees: uniOfferings.reduce((acc, o) => acc + (o.fees?.length ?? 0), 0),
        deadlines_count: deadlinesCount,
      },
    });
  }).sort((a, b) => a.university_name.localeCompare(b.university_name));

  return UniversityWebsiteRegistrySchema.parse({
    version: 1,
    refresh_interval_days: 365,
    updated_at: now.toISOString(),
    records,
  });
}

export function saveUniversityWebsiteRegistry(dataDir: string, registry: UniversityWebsiteRegistry): string {
  const path = getWebsiteRegistryPath(dataDir);
  mkdirSync(dirname(path), { recursive: true });
  const validated = UniversityWebsiteRegistrySchema.parse(registry);
  writeFileSync(path, `${JSON.stringify(validated, null, 2)}\n`);
  return path;
}

interface FetchPageResult {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  contentType: string;
  html: string;
  text: string;
  contentHash: string | null;
  robotsDenied?: boolean;
  error?: string;
}

class HostRobotsCache {
  private readonly cache = new Map<string, { body: string; unavailable: boolean }>();

  async isAllowed(url: string): Promise<boolean> {
    const parsed = new URL(url);
    const origin = parsed.origin;
    let entry = this.cache.get(origin);
    if (!entry) {
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          headers: { "User-Agent": USER_AGENT },
          redirect: "follow",
          signal: AbortSignal.timeout(5_000),
        });
        if (res.status === 404 || res.status === 410) {
          entry = { body: "", unavailable: false };
        } else if (res.ok) {
          entry = { body: await res.text(), unavailable: false };
        } else {
          // Non-200 non-404: treat as permissive only on 403/5xx? Conservative: respect robots.txt if valid, skip on explicit 503?
          // Many Pakistani university servers misconfigure /robots.txt to return 403/500 while serving public pages.
          // If status >= 400 we only deny if body explicitly has Disallow rules.
          const text = await res.text().catch(() => "");
          entry = { body: /^user-agent:/im.test(text) ? text : "", unavailable: false };
        }
      } catch {
        entry = { body: "", unavailable: false };
      }
      this.cache.set(origin, entry);
    }
    if (!entry.body) return true;
    return robotsAllows(entry.body, url, USER_AGENT);
  }
}

async function fetchOfficialPage(
  url: string,
  allowedHosts: string[],
  robotsCache: HostRobotsCache
): Promise<FetchPageResult> {
  try {
    assertOfficialUrl(url, allowedHosts);
  } catch (err) {
    return {
      ok: false,
      status: null,
      finalUrl: url,
      contentType: "",
      html: "",
      text: "",
      contentHash: null,
      error: err instanceof Error ? err.message : "URL host not approved",
    };
  }

  const allowed = await robotsCache.isAllowed(url);
  if (!allowed) {
    return {
      ok: false,
      status: null,
      finalUrl: url,
      contentType: "",
      html: "",
      text: "",
      contentHash: null,
      robotsDenied: true,
      error: "Disallowed by robots.txt",
    };
  }

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const finalUrl = res.url || url;
    try {
      assertOfficialUrl(finalUrl, allowedHosts);
    } catch {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType: "",
        html: "",
        text: "",
        contentHash: null,
        error: `Redirected outside official university host (${finalUrl})`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType: res.headers.get("content-type") ?? "",
        html: "",
        text: "",
        contentHash: null,
        error: `HTTP ${res.status}`,
      };
    }

    const contentLength = Number(res.headers.get("content-length") ?? "0");
    if (contentLength > MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType: res.headers.get("content-type") ?? "",
        html: "",
        text: "",
        contentHash: null,
        error: `Response exceeds ${Math.round(MAX_RESPONSE_BYTES / (1024 * 1024))} MiB limit`,
      };
    }

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType,
        html: "",
        text: "",
        contentHash: null,
        error: "Empty or oversized response",
      };
    }

    if (contentType.includes("application/pdf") || finalUrl.toLowerCase().endsWith(".pdf")) {
      const text = await extractDocumentText(buffer, "pdf").catch(() => "");
      if (!text.trim()) {
        return { ok: false, status: res.status, finalUrl, contentType, html: "", text: "", contentHash: null, error: "PDF had no extractable text" };
      }
      return {
        ok: true,
        status: res.status,
        finalUrl,
        contentType: "pdf",
        html: "",
        text,
        contentHash: hashContent(text),
      };
    }

    const rawHtml = buffer.toString("utf8");
    if (BOT_BLOCK_PATTERNS.test(rawHtml.slice(0, 4000))) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType,
        html: "",
        text: "",
        contentHash: null,
        error: "Blocked by anti-bot challenge",
      };
    }

    const sanitized = sanitizeHtml(rawHtml);
    return {
      ok: true,
      status: res.status,
      finalUrl,
      contentType: "html",
      html: sanitized.html,
      text: sanitized.text,
      contentHash: hashContent(sanitized.text || rawHtml),
    };
  } catch (err) {
    const msg = err instanceof Error
      ? `${err.message}${(err.cause as { code?: string } | undefined)?.code ? ` (${(err.cause as { code?: string }).code})` : ""}`
      : String(err);
    return {
      ok: false,
      status: null,
      finalUrl: url,
      contentType: "",
      html: "",
      text: "",
      contentHash: null,
      error: msg.slice(0, 180),
    };
  }
}

export function discoverLinksFromHtml(
  html: string,
  baseUrl: string,
  allowedHosts: string[]
): UniversityWebsiteRecord["discovered_urls"] {
  const $ = cheerio.load(html);
  const admissions = new Set<string>();
  const programs = new Set<string>();
  const fees = new Set<string>();
  const courses = new Set<string>();
  const academics = new Set<string>();

  const cleanBase = baseUrl.split("#")[0];

  $("a[href]").each((_idx, el) => {
    const href = ($(el).attr("href") ?? "").trim();
    if (!href || SKIP_HREF.test(href)) return;
    let resolved: string;
    try {
      const u = new URL(href, baseUrl);
      if (u.protocol === "http:") u.protocol = "https:";
      u.hash = "";
      resolved = assertOfficialUrl(u.toString(), allowedHosts).toString();
    } catch {
      return;
    }
    if (resolved === cleanBase || SKIP_HREF.test(resolved)) return;

    const text = ($(el).text() || $(el).attr("title") || $(el).attr("aria-label") || "").replace(/\s+/g, " ").trim();
    const pathname = new URL(resolved).pathname;
    const signal = `${text} ${pathname}`;

    if (FEES_HINT.test(signal) && fees.size < 6) {
      fees.add(resolved);
    }
    if (ACADEMICS_HINT.test(signal) && academics.size < 3) {
      academics.add(resolved);
    }
    if (COURSES_HINT.test(signal) && courses.size < 16) {
      courses.add(resolved);
    }
    if (PROGRAMS_HINT.test(signal) && programs.size < 8) {
      programs.add(resolved);
    }
    if (ADMISSIONS_HINT.test(signal) && admissions.size < 6) {
      admissions.add(resolved);
    }
  });

  return {
    admissions: [...admissions],
    programs: [...programs],
    fees: [...fees],
    courses: [...courses],
    academics: [...academics],
  };
}

function makeYearlySourceEntry(
  university: University,
  url: string,
  sourceType: SourceRegistryEntry["source_type"],
  allowedHosts: string[],
  nowIso: string,
  contentHash: string | null,
  labelSuffix?: string
): SourceRegistryEntry {
  const pathname = new URL(url).pathname.toLowerCase();
  const contentType: SourceRegistryEntry["content_type"] = pathname.endsWith(".pdf")
    ? "pdf"
    : pathname.endsWith(".docx")
      ? "docx"
      : pathname.endsWith(".doc")
        ? "doc"
        : "html";
  const idPrefix = sourceType.replace("university_", "");
  return SourceRegistryEntrySchema.parse({
    id: `university-${university.id}-${idPrefix}-${stableId("annual", sourceType, url).slice(-10)}`,
    name: `${university.name}${labelSuffix ? `: ${labelSuffix}` : ""}`.slice(0, 160),
    url,
    source_type: sourceType,
    university_id: university.id,
    enabled: true,
    schedule: "yearly",
    content_type: contentType,
    official: true,
    allowed_hosts: allowedHosts,
    selectors: { content: "main, article, #content, body", program_links: "a[href]" },
    patterns: {},
    robots_policy: {
      respect: true,
      user_agent: USER_AGENT,
      request_delay_ms: 1000,
    },
    fetch_state: {
      etag: null,
      last_modified: null,
      last_checked_at: nowIso,
      content_hash: contentHash,
    },
  });
}

function sameNormalizedProgram(a: string, b: string): boolean {
  const na = normalizeProgramName(stripDegreePrefix(a));
  const nb = normalizeProgramName(stripDegreePrefix(b));
  return na.length >= 3 && (na === nb || na.includes(nb) || nb.includes(na));
}

function mergeOffering(existing: ProgramOffering, incoming: ProgramOffering): ProgramOffering {
  const hasIncomingCourses = (incoming.courses?.length ?? 0) > 0;
  const existingCourses = existing.courses ?? [];
  const mergedCourses = hasIncomingCourses && (incoming.courses!.length >= existingCourses.length)
    ? incoming.courses
    : (existingCourses.length > 0 ? existingCourses : incoming.courses);

  const feeMap = new Map<string, NonNullable<ProgramOffering["fees"]>[number]>();
  for (const f of [...(existing.fees ?? []), ...(incoming.fees ?? [])]) {
    feeMap.set(`${f.label.toLowerCase()}|${f.amount}|${f.frequency}`, f);
  }
  const mergedFees = [...feeMap.values()];

  const hasCoursesAfter = Boolean(mergedCourses?.length) || (incoming.semester_count ?? existing.semester_count) != null || (incoming.course_count ?? existing.course_count) != null;
  const courseSource = hasIncomingCourses
    ? (incoming.course_details_source_url ?? existing.course_details_source_url)
    : (existing.course_details_source_url ?? incoming.course_details_source_url);
  const courseVerified = hasIncomingCourses
    ? (incoming.course_details_last_verified ?? existing.course_details_last_verified)
    : (existing.course_details_last_verified ?? incoming.course_details_last_verified);

  const academicSystem = (existing.academic_system && existing.academic_system !== "unknown")
    ? existing.academic_system
    : incoming.academic_system;
  const examComponents = [...new Set([...(existing.exam_components ?? []), ...(incoming.exam_components ?? [])])];
  const hasExam = (academicSystem && academicSystem !== "unknown") || examComponents.length > 0;
  const examSource = existing.exam_pattern_source_url ?? incoming.exam_pattern_source_url;
  const examVerified = existing.exam_pattern_last_verified ?? incoming.exam_pattern_last_verified;

  return {
    ...existing,
    discipline_id: existing.discipline_id ?? incoming.discipline_id,
    degree_id: existing.degree_id ?? incoming.degree_id,
    official_program_url: existing.official_program_url ?? incoming.official_program_url,
    duration_years: incoming.duration_years ?? existing.duration_years,
    credit_hours: incoming.credit_hours ?? existing.credit_hours,
    semester_count: hasCoursesAfter ? (incoming.semester_count ?? existing.semester_count ?? null) : null,
    course_count: mergedCourses?.length ? mergedCourses.length : (incoming.course_count ?? existing.course_count ?? null),
    courses: mergedCourses,
    course_details_source_url: hasCoursesAfter && courseSource ? courseSource : undefined,
    course_details_last_verified: hasCoursesAfter && courseSource ? (courseVerified ?? incoming.last_seen_on_official_site) : undefined,
    academic_system: hasExam && examSource ? academicSystem : existing.academic_system,
    exam_components: hasExam && examSource ? examComponents : existing.exam_components,
    exam_pattern_source_url: hasExam && examSource ? examSource : undefined,
    exam_pattern_last_verified: hasExam && examSource ? (examVerified ?? incoming.last_seen_on_official_site) : undefined,
    fees: mergedFees.length > 0 ? mergedFees : undefined,
    last_seen_on_official_site: incoming.last_seen_on_official_site ?? existing.last_seen_on_official_site,
  };
}

function sanitizeOfferingProvenance(offering: ProgramOffering, fallbackTimestamp: string): ProgramOffering {
  const hasExam = (offering.academic_system !== null && offering.academic_system !== undefined && offering.academic_system !== "unknown")
    || Boolean(offering.exam_components?.length);
  const hasCourseFacts = Boolean(offering.courses?.length) || offering.semester_count != null || offering.course_count != null;

  const next: ProgramOffering = { ...offering };

  if (hasExam && !next.exam_pattern_source_url) {
    next.academic_system = undefined;
    next.exam_components = [];
    next.exam_pattern_last_verified = undefined;
  } else if (next.exam_pattern_source_url && !hasExam) {
    next.exam_pattern_source_url = undefined;
    next.exam_pattern_last_verified = undefined;
  } else if (next.exam_pattern_source_url && !next.exam_pattern_last_verified) {
    next.exam_pattern_last_verified = fallbackTimestamp;
  }

  if (hasCourseFacts && !next.course_details_source_url) {
    next.courses = undefined;
    next.semester_count = undefined;
    next.course_count = undefined;
    next.course_details_last_verified = undefined;
  } else if (next.course_details_source_url && !hasCourseFacts) {
    next.course_details_source_url = undefined;
    next.course_details_last_verified = undefined;
  } else if (next.course_details_source_url && !next.course_details_last_verified) {
    next.course_details_last_verified = fallbackTimestamp;
  }

  return next;
}

async function scrapeOneUniversity(
  record: UniversityWebsiteRecord,
  university: University,
  catalog: PublishedCatalog,
  degreeAliases: Map<string, string>,
  curriculumAliases: CurriculumAliasConfig,
  robotsCache: HostRobotsCache,
  now: Date
): Promise<{
  updatedRecord: UniversityWebsiteRecord;
  newOfferings: ProgramOffering[];
  updatedOfferings: Map<string, ProgramOffering>;
  newDeadlines: Deadline[];
  newSources: SourceRegistryEntry[];
}> {
  const nowIso = now.toISOString();
  const nextRefreshIso = new Date(now.getTime() + ONE_YEAR_MS).toISOString();
  const newOfferings: ProgramOffering[] = [];
  const updatedOfferings = new Map<string, ProgramOffering>();
  const newDeadlines: Deadline[] = [];
  const newSources: SourceRegistryEntry[] = [];

  // Existing offerings for this university
  const uniOfferings = catalog.programOfferings.filter(o => o.university_id === university.id);
  const workingOfferings = new Map<string, ProgramOffering>(uniOfferings.map(o => [o.id, { ...o }]));

  const startUrl = record.resolved_website_url ?? normalizeHttpsUrl(university.website_url);
  if (!startUrl) {
    return {
      updatedRecord: {
        ...record,
        last_scraped_at: nowIso,
        next_refresh_at: nextRefreshIso,
        scrape_status: "unreachable",
        http_status: null,
        error: "No official website URL listed by HEC",
      },
      newOfferings,
      updatedOfferings,
      newDeadlines,
      newSources,
    };
  }

  const hostSet = new Set<string>();
  const baseWebsite = normalizeHttpsUrl(university.website_url) ?? startUrl;
  const canonicalHost = new URL(baseWebsite).hostname.toLowerCase().replace(/^www\./, "");
  hostSet.add(canonicalHost);
  const allowedHosts = [...hostSet];

  // Try homepage (and www/non-www fallback if DNS fails)
  let homeRes = await fetchOfficialPage(startUrl, allowedHosts, robotsCache);
  if (!homeRes.ok && !homeRes.robotsDenied && !homeRes.status) {
    const startHost = new URL(startUrl).hostname;
    const altUrl = startHost.startsWith("www.")
      ? startUrl.replace("://www.", "://")
      : startUrl.replace("://", "://www.");
    const altRes = await fetchOfficialPage(altUrl, allowedHosts, robotsCache);
    if (altRes.ok || altRes.status) homeRes = altRes;
  }

  const resolvedWebsiteUrl = homeRes.ok ? homeRes.finalUrl : startUrl;
  const discoveredAdmissions = new Set<string>(record.discovered_urls.admissions);
  const discoveredPrograms = new Set<string>(record.discovered_urls.programs);
  const discoveredFees = new Set<string>(record.discovered_urls.fees);
  const discoveredCourses = new Set<string>(record.discovered_urls.courses);
  const discoveredAcademics = new Set<string>(record.discovered_urls.academics);

  let successfulPages = 0;

  if (homeRes.ok) {
    successfulPages += 1;
    const homeSource = makeYearlySourceEntry(university, homeRes.finalUrl, "university_admissions", allowedHosts, nowIso, homeRes.contentHash, "Official Website");
    newSources.push(homeSource);

    if (homeRes.html) {
      const found = discoverLinksFromHtml(homeRes.html, homeRes.finalUrl, allowedHosts);
      for (const u of found.admissions) discoveredAdmissions.add(u);
      for (const u of found.programs) discoveredPrograms.add(u);
      for (const u of found.fees) discoveredFees.add(u);
      for (const u of found.courses) discoveredCourses.add(u);
      for (const u of found.academics) discoveredAcademics.add(u);

      // Also run admissions/program adapter on homepage itself
      const homeAdapted = adaptUniversityAdmissions({
        source: homeSource,
        html: homeRes.html,
        text: homeRes.text,
        retrievedAt: nowIso,
        contentHash: homeRes.contentHash ?? hashContent(homeRes.text),
        aliases: degreeAliases,
        curriculumAliases,
        curriculumDisciplines: catalog.curriculumDisciplines,
      });
      for (const po of homeAdapted.programOfferings) {
        const prev = workingOfferings.get(po.id);
        workingOfferings.set(po.id, prev ? mergeOffering(prev, po) : po);
      }
      newDeadlines.push(...homeAdapted.deadlines);
    }
  }

  // Build bounded queue of subpages to crawl for this university
  const fetchedUrls = new Set<string>([resolvedWebsiteUrl]);
  const admissionsQueue = [...discoveredAdmissions].slice(0, 3);
  const programsQueue = [...discoveredPrograms].slice(0, 4);
  const academicsQueue = [...discoveredAcademics].slice(0, 2);

  // 1) Fetch Admissions & Programs pages to discover programs, deadlines, and deeper course/fee links
  for (const pageUrl of [...admissionsQueue, ...programsQueue]) {
    if (fetchedUrls.has(pageUrl)) continue;
    fetchedUrls.add(pageUrl);
    const res = await fetchOfficialPage(pageUrl, allowedHosts, robotsCache);
    if (!res.ok) continue;
    successfulPages += 1;

    const src = makeYearlySourceEntry(university, res.finalUrl, "university_admissions", allowedHosts, nowIso, res.contentHash, "Programs & Admissions");
    newSources.push(src);

    if (res.html) {
      const deeper = discoverLinksFromHtml(res.html, res.finalUrl, allowedHosts);
      for (const u of deeper.fees) discoveredFees.add(u);
      for (const u of deeper.courses) discoveredCourses.add(u);
      for (const u of deeper.academics) discoveredAcademics.add(u);

      const adapted = adaptUniversityAdmissions({
        source: src,
        html: res.html,
        text: res.text,
        retrievedAt: nowIso,
        contentHash: res.contentHash ?? hashContent(res.text),
        aliases: degreeAliases,
        curriculumAliases,
        curriculumDisciplines: catalog.curriculumDisciplines,
      });

      for (const po of adapted.programOfferings) {
        if (po.official_program_url) discoveredCourses.add(po.official_program_url);
        const prev = workingOfferings.get(po.id);
        workingOfferings.set(po.id, prev ? mergeOffering(prev, po) : po);
      }
      newDeadlines.push(...adapted.deadlines);
    }
  }

  // Also add existing offerings' official_program_url into courses queue so we scrape course outlines for known offerings!
  for (const offering of workingOfferings.values()) {
    if (offering.official_program_url) {
      const norm = normalizeHttpsUrl(offering.official_program_url);
      if (norm) discoveredCourses.add(norm);
    }
  }

  // 2) Fetch Course / Program Detail pages (up to 12 per university) to extract semester course outlines & credit hours
  const courseQueue = [...discoveredCourses].slice(0, 12);
  for (const courseUrl of courseQueue) {
    if (fetchedUrls.has(courseUrl)) continue;
    fetchedUrls.add(courseUrl);
    const res = await fetchOfficialPage(courseUrl, allowedHosts, robotsCache);
    if (!res.ok) continue;
    successfulPages += 1;

    const src = makeYearlySourceEntry(university, res.finalUrl, "university_programs", allowedHosts, nowIso, res.contentHash, "Program Course Outline");
    newSources.push(src);

    const details = extractUniversityProgramDetails({
      html: res.html || null,
      text: res.text,
      sourceUrl: res.finalUrl,
      verifiedAt: nowIso,
    });

    if (res.html) {
      const deeper = discoverLinksFromHtml(res.html, res.finalUrl, allowedHosts);
      for (const u of deeper.fees) discoveredFees.add(u);
    }

    const hasUsefulDetails = details.courses.length > 0
      || details.fees.length > 0
      || details.duration_years !== null
      || details.credit_hours !== null
      || details.semester_count !== null
      || details.academic_system !== null;
    if (!hasUsefulDetails) continue;

    // Match to offerings by official_program_url or heading/title match
    const pageTitle = res.html
      ? cheerio.load(res.html)("h1, title").first().text().replace(/\s+/g, " ").trim()
      : "";

    for (const [id, offering] of workingOfferings.entries()) {
      const urlMatches = offering.official_program_url && (
        offering.official_program_url === res.finalUrl || offering.official_program_url === courseUrl
      );
      const nameMatches = pageTitle.length >= 4 && sameNormalizedProgram(offering.raw_program_name, pageTitle);
      if (!urlMatches && !nameMatches) continue;

      const updated = applyUniversityProgramDetails(offering, details, {
        sourceUrl: res.finalUrl,
        verifiedAt: nowIso,
        trust: officialTrust(src, nowIso, res.contentHash ?? hashContent(res.text), "University-published program details."),
      });
      workingOfferings.set(id, updated);
    }
  }

  // 3) Fetch Fee Structure pages (up to 3 per university)
  const finalFeesQueue = [...discoveredFees].slice(0, 3);
  for (const feeUrl of finalFeesQueue) {
    if (fetchedUrls.has(feeUrl)) continue;
    fetchedUrls.add(feeUrl);
    const res = await fetchOfficialPage(feeUrl, allowedHosts, robotsCache);
    if (!res.ok) continue;
    successfulPages += 1;

    const src = makeYearlySourceEntry(university, res.finalUrl, "university_fees", allowedHosts, nowIso, res.contentHash, "Official Fee Structure");
    newSources.push(src);

    const generalFees = extractProgramFees({
      html: res.html || null,
      text: res.text,
      sourceUrl: res.finalUrl,
      verifiedAt: nowIso,
    });

    for (const [id, offering] of workingOfferings.entries()) {
      const specificFees = extractProgramFees({
        html: res.html || null,
        text: res.text,
        sourceUrl: res.finalUrl,
        verifiedAt: nowIso,
        programName: offering.raw_program_name,
      });
      const feesToApply = specificFees.length > 0 ? specificFees : generalFees;
      if (feesToApply.length === 0) continue;

      const updated = applyUniversityProgramDetails(offering, {
        duration_years: null,
        semester_count: null,
        course_count: null,
        credit_hours: null,
        academic_system: null,
        exam_components: [],
        courses: [],
        fees: feesToApply,
      }, {
        sourceUrl: res.finalUrl,
        verifiedAt: nowIso,
      });
      workingOfferings.set(id, updated);
    }
  }

  // 4) Fetch Academic Policy / Exam pages (up to 2 per university)
  for (const acadUrl of academicsQueue) {
    if (fetchedUrls.has(acadUrl)) continue;
    fetchedUrls.add(acadUrl);
    const res = await fetchOfficialPage(acadUrl, allowedHosts, robotsCache);
    if (!res.ok) continue;
    successfulPages += 1;

    const src = makeYearlySourceEntry(university, res.finalUrl, "university_academics", allowedHosts, nowIso, res.contentHash, "Academic Policy");
    newSources.push(src);

    const details = extractUniversityProgramDetails({
      html: res.html || null,
      text: res.text,
      sourceUrl: res.finalUrl,
      verifiedAt: nowIso,
    });
    if (!details.academic_system && details.exam_components.length === 0) continue;

    for (const [id, offering] of workingOfferings.entries()) {
      const updated = applyUniversityProgramDetails(offering, {
        duration_years: null,
        semester_count: null,
        course_count: null,
        credit_hours: null,
        academic_system: details.academic_system,
        exam_components: details.exam_components,
        courses: [],
        fees: [],
      }, {
        sourceUrl: res.finalUrl,
        verifiedAt: nowIso,
      });
      workingOfferings.set(id, updated);
    }
  }

  // Separate new offerings vs updated offerings
  const existingIds = new Set(uniOfferings.map(o => o.id));
  for (const [id, offering] of workingOfferings.entries()) {
    const cleanOffering = sanitizeOfferingProvenance(offering, nowIso);
    if (existingIds.has(id)) updatedOfferings.set(id, cleanOffering);
    else newOfferings.push(cleanOffering);
  }

  const finalOfferingsList = [...workingOfferings.values()];
  const offeringIds = new Set(finalOfferingsList.map(o => o.id));
  const deadlinesCount = catalog.deadlines.filter(d => offeringIds.has(d.program_id)).length + newDeadlines.length;

  let scrapeStatus: UniversityWebsiteRecord["scrape_status"];
  if (homeRes.robotsDenied && successfulPages === 0) scrapeStatus = "robots_denied";
  else if (successfulPages === 0) scrapeStatus = "unreachable";
  else if (finalOfferingsList.length > 0 || finalFeesQueue.length > 0 || courseQueue.length > 0) scrapeStatus = "scraped";
  else scrapeStatus = "partial";

  const updatedRecord = UniversityWebsiteRecordSchema.parse({
    ...record,
    resolved_website_url: resolvedWebsiteUrl,
    allowed_hosts: uniqueSorted(allowedHosts),
    discovered_urls: {
      admissions: uniqueSorted([...discoveredAdmissions], 8),
      programs: uniqueSorted([...discoveredPrograms], 12),
      fees: uniqueSorted([...discoveredFees], 8),
      courses: uniqueSorted([...discoveredCourses], 20),
      academics: uniqueSorted([...discoveredAcademics], 6),
    },
    scrape_schedule: record.scrape_schedule ?? "yearly",
    last_scraped_at: nowIso,
    next_refresh_at: nextRefreshIso,
    scrape_status: scrapeStatus,
    http_status: homeRes.status,
    error: successfulPages === 0 ? (homeRes.error ?? "Site unreachable") : null,
    extracted_summary: {
      programs_count: finalOfferingsList.length,
      offerings_with_courses: finalOfferingsList.filter(o => (o.courses?.length ?? 0) > 0).length,
      offerings_with_fees: finalOfferingsList.filter(o => (o.fees?.length ?? 0) > 0).length,
      total_courses: finalOfferingsList.reduce((acc, o) => acc + (o.courses?.length ?? 0), 0),
      total_fees: finalOfferingsList.reduce((acc, o) => acc + (o.fees?.length ?? 0), 0),
      deadlines_count: deadlinesCount,
    },
  });

  return {
    updatedRecord,
    newOfferings,
    updatedOfferings,
    newDeadlines,
    newSources,
  };
}

async function refreshHecCurriculumDetails(
  catalog: PublishedCatalog,
  now: Date,
  force: boolean,
  onProgress?: (msg: string) => void
): Promise<number> {
  const nowIso = now.toISOString();
  let updatedCount = 0;

  const detailsByDiscipline = new Map<string, CurriculumDetail[]>();
  for (const d of catalog.curriculumDetails) {
    const list = detailsByDiscipline.get(d.discipline_id) ?? [];
    list.push(d);
    detailsByDiscipline.set(d.discipline_id, list);
  }

  const targets = catalog.curriculumDisciplines.filter(disc => {
    if (!disc.curriculum_url || !disc.curriculum_url.toLowerCase().endsWith(".pdf")) return false;
    const existing = detailsByDiscipline.get(disc.id) ?? [];
    if (force) return true;
    // Re-extract if missing semesters or duration/credits, or if older than 1 year
    const primary = existing[0];
    if (!primary) return true;
    const lastMs = primary.trust.last_verified ? Date.parse(primary.trust.last_verified) : NaN;
    const isStale = !Number.isFinite(lastMs) || (now.getTime() - lastMs) >= ONE_YEAR_MS;
    const missingBreakdown = primary.semesters.length === 0 || primary.duration_years === null || primary.total_credit_hours === null;
    return isStale || missingBreakdown;
  });

  onProgress?.(`[HEC Curricula] Checking ${targets.length} HEC curriculum PDFs...`);

  const concurrency = 6;
  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor++;
      const disc = targets[idx];
      if (!disc.curriculum_url) continue;
      try {
        assertOfficialUrl(disc.curriculum_url, ["hec.gov.pk"]);
        const res = await fetch(disc.curriculum_url, {
          headers: { "User-Agent": USER_AGENT },
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength === 0 || buf.byteLength > MAX_RESPONSE_BYTES) continue;
        const text = await extractDocumentText(buf, "pdf").catch(() => "");
        if (!text.trim()) continue;
        const parsed = parseCurriculumText(text);
        const hasAny = parsed.duration_years !== null
          || parsed.semester_count !== null
          || parsed.total_credit_hours !== null
          || parsed.semesters.length > 0;
        if (!hasAny) continue;

        const detailIdx = catalog.curriculumDetails.findIndex(d => d.discipline_id === disc.id);
        const existing = detailIdx >= 0 ? catalog.curriculumDetails[detailIdx] : null;
        const shouldUpdate = !existing
          || (parsed.semesters.length > existing.semesters.length)
          || (existing.duration_years === null && parsed.duration_years !== null)
          || (existing.total_credit_hours === null && parsed.total_credit_hours !== null)
          || (existing.semester_count === null && parsed.semester_count !== null)
          || force;

        if (!shouldUpdate || !existing) continue;

        const mergedSemesters = parsed.semesters.length >= existing.semesters.length ? parsed.semesters : existing.semesters;
        catalog.curriculumDetails[detailIdx] = {
          ...existing,
          duration_years: parsed.duration_years ?? existing.duration_years,
          semester_count: parsed.semester_count ?? existing.semester_count,
          total_credit_hours: parsed.total_credit_hours ?? existing.total_credit_hours,
          course_count: parsed.course_count ?? existing.course_count,
          academic_system: parsed.academic_system !== "unknown" ? parsed.academic_system : existing.academic_system,
          semesters: mergedSemesters,
          extraction_status: "extracted",
          counting_method: parsed.counting_method ?? existing.counting_method,
          trust: {
            ...existing.trust,
            last_verified: nowIso,
            status: "VERIFIED",
            confidence: "high",
            snapshot_ref: hashContent(buf.toString("base64").slice(0, 65536)),
          },
        };
        updatedCount += 1;
      } catch {
        continue;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, targets.length)) }, () => worker()));
  return updatedCount;
}

export async function runAnnualUniversityScrape(options: AnnualScrapeOptions): Promise<AnnualScrapeReport> {
  const now = (options.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const dataDir = options.dataDir;
  const log = options.onProgress ?? ((m: string) => console.log(m));

  const catalog = readGeneratedCatalog(dataDir);
  const degreeAliases = loadDegreeAliases(join(dataDir, "degree-aliases.json"), new Set(catalog.degrees.map(d => d.id)));
  const curriculumAliases = loadCurriculumAliases(join(dataDir, "curriculum-aliases.json"));

  const registry = loadOrInitUniversityWebsiteRegistry(dataDir, catalog, now);
  const uniById = new Map(catalog.universities.map(u => [u.id, u]));

  let dueIndices = registry.records
    .map((rec, index) => ({ rec, index }))
    .filter(({ rec }) => {
      if (options.universityIds && options.universityIds.length > 0) {
        return options.universityIds.includes(rec.university_id);
      }
      return isUniversityRecordDue(rec, now, {
        force: options.force,
        retryUnreachable: options.retryUnreachable,
      });
    });

  if (options.maxUniversities && options.maxUniversities > 0) {
    dueIndices = dueIndices.slice(0, options.maxUniversities);
  }

  const skippedFresh = registry.records.length - dueIndices.length;
  log(`University website registry loaded: ${registry.records.length} total, ${dueIndices.length} due for annual refresh, ${skippedFresh} already fresh (< 365 days).`);

  const robotsCache = new HostRobotsCache();
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 12, 20));
  let cursor = 0;
  let completed = 0;
  let scrapedCount = 0;
  let partialCount = 0;
  let unreachableCount = 0;
  let robotsDeniedCount = 0;
  let programsAddedOrUpdated = 0;

  const allNewOfferings = new Map<string, ProgramOffering>();
  const allUpdatedOfferings = new Map<string, ProgramOffering>();
  const allNewDeadlines = new Map<string, Deadline>();
  const allNewSources = new Map<string, SourceRegistryEntry>();

  const worker = async () => {
    while (cursor < dueIndices.length) {
      const item = dueIndices[cursor++];
      const uni = uniById.get(item.rec.university_id);
      if (!uni) continue;

      const res = await scrapeOneUniversity(
        item.rec,
        uni,
        catalog,
        degreeAliases,
        curriculumAliases,
        robotsCache,
        now
      );

      registry.records[item.index] = res.updatedRecord;
      if (res.updatedRecord.scrape_status === "scraped") scrapedCount += 1;
      else if (res.updatedRecord.scrape_status === "partial") partialCount += 1;
      else if (res.updatedRecord.scrape_status === "robots_denied") robotsDeniedCount += 1;
      else unreachableCount += 1;

      for (const po of res.newOfferings) {
        allNewOfferings.set(po.id, po);
        programsAddedOrUpdated += 1;
      }
      for (const [id, po] of res.updatedOfferings.entries()) {
        allUpdatedOfferings.set(id, po);
        programsAddedOrUpdated += 1;
      }
      for (const dl of res.newDeadlines) {
        const key = `${dl.program_id}|${dl.type}|${dl.date}`;
        allNewDeadlines.set(key, dl);
      }
      for (const src of res.newSources) {
        allNewSources.set(src.id, src);
      }

      completed += 1;
      if (completed % 25 === 0 || completed === dueIndices.length) {
        log(`  Progress: ${completed}/${dueIndices.length} universities processed (scraped=${scrapedCount}, partial=${partialCount}, unreachable=${unreachableCount})`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, dueIndices.length)) }, () => worker()));

  // Merge updated & newly discovered offerings into catalog
  const offeringMap = new Map<string, ProgramOffering>(catalog.programOfferings.map(o => [o.id, o]));
  for (const [id, po] of allUpdatedOfferings.entries()) {
    offeringMap.set(id, sanitizeOfferingProvenance(po, nowIso));
  }
  for (const [id, po] of allNewOfferings.entries()) {
    const existing = offeringMap.get(id);
    offeringMap.set(id, sanitizeOfferingProvenance(existing ? mergeOffering(existing, po) : po, nowIso));
  }
  catalog.programOfferings = [...offeringMap.values()].sort((a, b) => a.id.localeCompare(b.id));

  // Merge deadlines
  const validProgramIds = new Set(catalog.programOfferings.map(o => o.id));
  const deadlineMap = new Map<string, Deadline>();
  for (const dl of catalog.deadlines) {
    if (validProgramIds.has(dl.program_id)) {
      deadlineMap.set(`${dl.program_id}|${dl.type}|${dl.date}`, dl);
    }
  }
  for (const [key, dl] of allNewDeadlines.entries()) {
    if (validProgramIds.has(dl.program_id) && dl.certainty === "official" && dl.timezone === "Asia/Karachi" && dl.trust.status !== "NEEDS_REVIEW") {
      deadlineMap.set(key, dl);
    }
  }
  catalog.deadlines = [...deadlineMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Merge yearly university sources so every scraped URL is registry-approved
  const sourceMap = new Map<string, SourceRegistryEntry>(
    (catalog.universitySources?.sources ?? []).map(s => [s.id, { ...s, schedule: "yearly" as const }])
  );
  for (const [id, src] of allNewSources.entries()) {
    sourceMap.set(id, src);
  }
  catalog.universitySources = {
    version: catalog.universitySources?.version ?? 1,
    updated_at: nowIso,
    sources: [...sourceMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };

  // Update university admissions_url where newly discovered
  const recordByUni = new Map(registry.records.map(r => [r.university_id, r]));
  catalog.universities = catalog.universities.map(u => {
    const rec = recordByUni.get(u.id);
    if (!rec) return u;
    return {
      ...u,
      admissions_url: rec.discovered_urls.admissions[0] ?? u.admissions_url,
    };
  });

  // Optionally refresh HEC Curriculum PDFs
  let hecCurriculaUpdated = 0;
  if (options.refreshHecCurricula !== false) {
    hecCurriculaUpdated = await refreshHecCurriculumDetails(catalog, now, Boolean(options.force), log);
    log(`[HEC Curricula] Updated ${hecCurriculaUpdated} curriculum breakdowns from official HEC PDFs.`);
  }

  // Persist generated catalog JSON files
  const genDir = join(dataDir, "generated");
  mkdirSync(genDir, { recursive: true });
  writeFileSync(join(genDir, "universities.json"), `${JSON.stringify(catalog.universities, null, 2)}\n`);
  writeFileSync(join(genDir, "program-offerings.json"), `${JSON.stringify(catalog.programOfferings, null, 2)}\n`);
  writeFileSync(join(genDir, "deadlines.json"), `${JSON.stringify(catalog.deadlines, null, 2)}\n`);
  writeFileSync(join(genDir, "university-sources.json"), `${JSON.stringify(catalog.universitySources, null, 2)}\n`);
  writeFileSync(join(genDir, "curriculum-details.json"), `${JSON.stringify(catalog.curriculumDetails, null, 2)}\n`);
  writeFileSync(join(genDir, "curriculum-disciplines.json"), `${JSON.stringify(catalog.curriculumDisciplines, null, 2)}\n`);

  // Save persistent university website records registry
  registry.updated_at = nowIso;
  const registryPath = saveUniversityWebsiteRegistry(dataDir, registry);

  // Sync to local SQLite DB (catalog + university website records)
  if (!process.env.VITEST) {
    const dbPath = resolveDatabasePath(join(dataDir, "raahnuma.db"));
    syncCatalogToLocalDb(catalog, dbPath);
    syncUniversityWebsiteRecordsToLocalDb(registry.records, dbPath);
    log(`[SQLite] Synced catalog & ${registry.records.length} university website records into ${dbPath}`);

    if (options.syncSupabase) {
      const sb = await syncCatalogToSupabase(catalog);
      log(`[Supabase] ${sb.synced ? `Synced (${sb.universities} unis, ${sb.offerings} offerings)` : `Skipped/Notice: ${sb.errors.join("; ")}`}`);
    }
  }

  return {
    totalUniversities: registry.records.length,
    dueUniversities: dueIndices.length,
    skippedFresh,
    scrapedCount,
    partialCount,
    unreachableCount,
    robotsDeniedCount,
    programsAddedOrUpdated,
    offeringsWithCourses: catalog.programOfferings.filter(o => (o.courses?.length ?? 0) > 0).length,
    offeringsWithFees: catalog.programOfferings.filter(o => (o.fees?.length ?? 0) > 0).length,
    deadlinesTotal: catalog.deadlines.length,
    hecCurriculaUpdated,
    registryPath,
  };
}
