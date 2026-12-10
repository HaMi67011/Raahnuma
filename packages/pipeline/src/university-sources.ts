import * as cheerio from "cheerio";
import type { ProgramOffering, SourceRegistry, SourceRegistryEntry, University } from "@raahnuma/schema";
import { SourceRegistryEntrySchema } from "@raahnuma/schema";
import { assertOfficialUrl } from "./robots";
import { stableId } from "./trust";
import type { SourceCheckResult } from "./types";

const ADMISSIONS_LINK = /\b(?:admissions?|admission\s+schedule|important\s+dates?|dates?\s+to\s+remember|apply\s+(?:now|online)|application\s+(?:form|portal|deadline))\b/i;
const ACADEMIC_LINK = /\b(?:examination|exam\s+policy|academic\s+regulations?|semester\s+system|assessment\s+policy|grading\s+system|academic\s+policy|academic\s+rules?)\b/i;
const COURSE_DETAIL_LINK = /\b(?:course\s+details?|curriculum|scheme\s+of\s+(?:studies|program)|program(?:me)?\s+structure|study\s+plan|course\s+outline|course\s+scheme)\b/i;
const FEE_LINK = /\b(?:fees?|tuition|charges?|prospectus)\b/i;
const ROBOTS_POLICY = {
  respect: true,
  user_agent: "RaahnumaSourceBot/1.0 (official university catalog)",
  request_delay_ms: 1000,
};

function emptyFetchState(): SourceRegistryEntry["fetch_state"] {
  return { etag: null, last_modified: null, last_checked_at: null, content_hash: null };
}

function content_type(url: string): SourceRegistryEntry["content_type"] {
  const pathname = new URL(url).pathname.toLowerCase();
  if (pathname.endsWith(".pdf")) return "pdf";
  if (pathname.endsWith(".docx")) return "docx";
  if (pathname.endsWith(".doc")) return "doc";
  return "html";
}

function withoutHash(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  return parsed.toString();
}

function httpsWebsiteUrl(university: University): string | null {
  if (!university.website_url || !university.website_source_url) return null;
  try {
    assertOfficialUrl(university.website_source_url, ["hec.gov.pk"]);
    const url = new URL(university.website_url);
    if (url.username || url.password || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
    url.protocol = "https:";
    return assertOfficialUrl(url.toString(), [url.hostname]).toString();
  } catch {
    return null;
  }
}

export function makeHecProfileSource(university: University): SourceRegistryEntry | null {
  if (!university.hec_profile_url) return null;
  try {
    assertOfficialUrl(university.hec_profile_url, ["hec.gov.pk"]);
    return SourceRegistryEntrySchema.parse({
      id: `hec-profile-${university.id}`,
      name: `${university.name} HEC profile`,
      url: university.hec_profile_url,
      source_type: "hec_university_profiles",
      university_id: null,
      enabled: true,
      schedule: "weekly",
      content_type: "html",
      official: true,
      allowed_hosts: ["hec.gov.pk"],
      selectors: { content: "body" },
      patterns: {},
      robots_policy: ROBOTS_POLICY,
      fetch_state: emptyFetchState(),
    });
  } catch {
    return null;
  }
}

export function makeUniversityWebsiteSource(university: University): SourceRegistryEntry | null {
  const url = httpsWebsiteUrl(university);
  if (!url) return null;
  const hostname = new URL(url).hostname;
  return SourceRegistryEntrySchema.parse({
    id: `university-${university.id}-website`,
    name: `${university.name} official website`,
    url,
    source_type: "university_admissions",
    university_id: university.id,
    enabled: true,
    schedule: "weekly",
    content_type: "html",
    official: true,
    allowed_hosts: [hostname],
    selectors: { content: "main, article, #content, body", program_links: "a[href]" },
    patterns: {},
    robots_policy: ROBOTS_POLICY,
    fetch_state: emptyFetchState(),
  });
}

export function discoverAdmissionsSources(
  checked: SourceCheckResult,
  websiteSource: SourceRegistryEntry,
  university: University
): SourceRegistryEntry[] {
  if (!checked.html || checked.run.status !== "success" || websiteSource.patterns.admissions_parent) return [];
  const $ = cheerio.load(checked.html);
  const discovered = new Map<string, SourceRegistryEntry>();
  $("a[href]").each((_index, anchor) => {
    if (discovered.size >= 3) return;
    const node = $(anchor);
    const label = node.text().replace(/\s+/g, " ").trim() || node.attr("title") || "";
    if (!label || label.length > 140 || !ADMISSIONS_LINK.test(label)) return;
    const href = node.attr("href");
    if (!href || /^(?:javascript|mailto|tel):/i.test(href)) return;
    try {
      const url = withoutHash(assertOfficialUrl(new URL(href, websiteSource.url).toString(), websiteSource.allowed_hosts).toString());
      if (url === withoutHash(websiteSource.url)) return;
      const id = `university-${university.id}-admissions-${stableId("admissions-link", url).slice(-10)}`;
      discovered.set(id, SourceRegistryEntrySchema.parse({
        id,
        name: `${university.name}: ${label}`,
        url,
        source_type: "university_admissions",
        university_id: university.id,
        enabled: true,
        schedule: "daily",
        content_type: content_type(url),
        official: true,
        allowed_hosts: websiteSource.allowed_hosts,
        selectors: { content: "main, article, #content, body", program_links: "a[href]" },
        patterns: { admissions_parent: websiteSource.url },
        robots_policy: ROBOTS_POLICY,
        fetch_state: emptyFetchState(),
      }));
    } catch {
      return;
    }
  });
  return [...discovered.values()];
}

export function discoverAcademicSources(
  checked: SourceCheckResult,
  websiteSource: SourceRegistryEntry,
  university: University
): SourceRegistryEntry[] {
  if (!checked.html || checked.run.status !== "success" || !university.id) return [];
  const $ = cheerio.load(checked.html);
  const discovered = new Map<string, SourceRegistryEntry>();
  $("a[href]").each((_index, anchor) => {
    if (discovered.size >= 3) return;
    const node = $(anchor);
    const label = node.text().replace(/\s+/g, " ").trim();
    if (!label || label.length > 140 || !ACADEMIC_LINK.test(label)) return;
    const href = node.attr("href");
    if (!href || /^(?:javascript|mailto|tel):/i.test(href)) return;
    try {
      const url = assertOfficialUrl(new URL(href, websiteSource.url).toString(), websiteSource.allowed_hosts).toString();
      if (url === websiteSource.url) return;
      const id = `university-${university.id}-academic-${stableId("link", url).slice(-10)}`;
      discovered.set(id, SourceRegistryEntrySchema.parse({
        id,
        name: `${university.name}: ${label}`,
        url,
        source_type: "university_academics",
        university_id: university.id,
        enabled: true,
        schedule: "weekly",
        content_type: content_type(url),
        official: true,
        allowed_hosts: websiteSource.allowed_hosts,
        selectors: { content: "main, article, #content, body" },
        patterns: {},
        robots_policy: ROBOTS_POLICY,
        fetch_state: emptyFetchState(),
      }));
    } catch {
      return;
    }
  });
  return [...discovered.values()];
}

export function discoverProgramSources(
  checked: SourceCheckResult,
  websiteSource: SourceRegistryEntry,
  university: University,
  offerings: ProgramOffering[]
): SourceRegistryEntry[] {
  if (!checked.html || checked.run.status !== "success") return [];
  const urls = new Map<string, string>();
  for (const offering of offerings) {
    if (!offering.official_program_url) continue;
    try {
      const url = withoutHash(assertOfficialUrl(offering.official_program_url, websiteSource.allowed_hosts).toString());
      if (url !== withoutHash(websiteSource.url)) urls.set(url, offering.raw_program_name);
    } catch {
      continue;
    }
  }
  return [...urls.entries()].slice(0, 400).map(([url, programName]) => SourceRegistryEntrySchema.parse({
    id: `university-${university.id}-program-${stableId("link", url).slice(-10)}`,
    name: `${university.name}: ${programName}`,
    url,
    source_type: "university_programs",
    university_id: university.id,
    enabled: true,
    schedule: "weekly",
    content_type: content_type(url),
    official: true,
    allowed_hosts: websiteSource.allowed_hosts,
    selectors: { content: "main, article, #content, body" },
    patterns: {},
    robots_policy: ROBOTS_POLICY,
    fetch_state: emptyFetchState(),
  }));
}

export function discoverCourseDetailSources(
  checked: SourceCheckResult,
  programSource: SourceRegistryEntry,
  university: University
): SourceRegistryEntry[] {
  if (!checked.html || checked.run.status !== "success" || programSource.patterns.program_url) return [];
  const $ = cheerio.load(checked.html);
  const discovered = new Map<string, SourceRegistryEntry>();
  $("a[href]").each((_index, anchor) => {
    if (discovered.size >= 3) return;
    const node = $(anchor);
    const href = node.attr("href");
    if (!href || /^(?:javascript|mailto|tel):/i.test(href)) return;
    const label = node.text().replace(/\s+/g, " ").trim() || node.attr("title") || "";
    if (!label || label.length > 160 || !COURSE_DETAIL_LINK.test(label)) return;
    try {
      const url = withoutHash(assertOfficialUrl(new URL(href, programSource.url).toString(), programSource.allowed_hosts).toString());
      if (url === withoutHash(programSource.url)) return;
      const id = `university-${university.id}-course-${stableId("course-link", programSource.url, url).slice(-10)}`;
      discovered.set(id, SourceRegistryEntrySchema.parse({
        id,
        name: `${university.name}: ${label.slice(0, 120)}`,
        url,
        source_type: "university_programs",
        university_id: university.id,
        enabled: true,
        schedule: "weekly",
        content_type: content_type(url),
        official: true,
        allowed_hosts: programSource.allowed_hosts,
        selectors: { content: "main, article, #content, body" },
        patterns: { program_url: programSource.url },
        robots_policy: ROBOTS_POLICY,
        fetch_state: emptyFetchState(),
      }));
    } catch {
      return;
    }
  });
  return [...discovered.values()];
}

export function discoverFeeSources(
  checked: SourceCheckResult,
  websiteSource: SourceRegistryEntry,
  university: University
): SourceRegistryEntry[] {
  if (!checked.html || checked.run.status !== "success") return [];
  const $ = cheerio.load(checked.html);
  const discovered = new Map<string, SourceRegistryEntry>();
  $("a[href]").each((_index, anchor) => {
    if (discovered.size >= 5) return;
    const node = $(anchor);
    const href = node.attr("href");
    if (!href || /^(?:javascript|mailto|tel):/i.test(href)) return;
    const label = node.text().replace(/\s+/g, " ").trim() || node.attr("title") || "";
    if (/\b(?:exam|examination)\b/i.test(label) && !/\b(?:prospectus|tuition|fee\s+structure)\b/i.test(label)) return;
    if (!FEE_LINK.test(label)) return;
    try {
      const url = withoutHash(assertOfficialUrl(new URL(href, websiteSource.url).toString(), websiteSource.allowed_hosts).toString());
      if (url === withoutHash(websiteSource.url)) return;
      const id = `university-${university.id}-fees-${stableId("link", url).slice(-10)}`;
      discovered.set(id, SourceRegistryEntrySchema.parse({
        id,
        name: `${university.name}: ${label.slice(0, 120)}`,
        url,
        source_type: "university_fees",
        university_id: university.id,
        enabled: true,
        schedule: "weekly",
        content_type: content_type(url),
        official: true,
        allowed_hosts: websiteSource.allowed_hosts,
        selectors: { content: "main, article, #content, body" },
        patterns: {},
        robots_policy: ROBOTS_POLICY,
        fetch_state: emptyFetchState(),
      }));
    } catch {
      return;
    }
  });
  return [...discovered.values()];
}

export function syncUniversitySources(
  universities: University[],
  previous: SourceRegistry,
  discoveries: SourceRegistryEntry[] = [],
  now = new Date()
): SourceRegistry {
  const previousById = new Map(previous.sources.map(source => [source.id, source]));
  const sources = new Map<string, SourceRegistryEntry>();
  const add = (source: SourceRegistryEntry | null): void => {
    if (!source) return;
    const existing = previousById.get(source.id);
    sources.set(source.id, existing ? { ...source, fetch_state: existing.fetch_state } : source);
  };
  for (const university of universities) {
    add(makeHecProfileSource(university));
    add(makeUniversityWebsiteSource(university));
  }
  for (const source of discoveries) {
    if (universities.some(university => university.id === source.university_id)) add(source);
  }
  for (const source of previous.sources) {
    const university = universities.find(item => item.id === source.university_id);
    const hasCurrentWebsiteProvenance = Boolean(university?.website_url && university.website_source_url);
    const websiteHost = university?.website_url ? new URL(university.website_url).hostname.toLowerCase() : null;
    const matchesWebsiteHost = websiteHost !== null && source.allowed_hosts.includes(websiteHost);
    if (["university_admissions", "university_academics", "university_programs", "university_fees"].includes(source.source_type) && !sources.has(source.id)
      && hasCurrentWebsiteProvenance && matchesWebsiteHost) add(source);
  }
  return { version: 1, updated_at: now.toISOString(), sources: [...sources.values()] };
}
