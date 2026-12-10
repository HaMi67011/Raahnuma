import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { SourceRegistrySchema, type SourceRegistry, type SourceRegistryEntry, type SourceRun } from "@raahnuma/schema";
import { extractDocumentText, hashContent, sanitizeHtml } from "./normalization";
import { assertOfficialUrl, checkRobots } from "./robots";
import type { Fetcher, SourceCheckResult } from "./types";

export type { SourceRegistryEntry } from "@raahnuma/schema";

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const defaultFetcher: Fetcher = input => fetch(input);

export interface SourceCheckOptions {
  fetcher?: Fetcher;
  now?: () => Date;
  force?: boolean;
  dataDir?: string;
}

export interface SourceCheckSummary {
  hasChanges: boolean;
  changesSummary: string;
  runs: SourceRun[];
  results: SourceCheckResult[];
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`Official source returned HTTP ${status}`);
  }
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

interface VerifiedSnapshotContent {
  html: string;
  text: string;
  contentHash: string;
  retrievedAt: string;
  sha256: string;
}

function isNetworkFetchError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "AbortError" || error.name === "TimeoutError") return true;
  const cause = error.cause as { code?: unknown } | undefined;
  const code = typeof cause?.code === "string" ? cause.code : "";
  if ([
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "CERT_HAS_EXPIRED",
    "ECONNREFUSED",
    "ECONNRESET",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ETIMEDOUT",
    "UND_ERR_CONNECT_TIMEOUT",
  ].includes(code)) return true;
  return error instanceof TypeError && /fetch failed|network error|failed to fetch/i.test(error.message);
}

function loadVerifiedSnapshot(source: SourceRegistryEntry, dataDir?: string): VerifiedSnapshotContent {
  const snapshot = source.verified_snapshot;
  if (!snapshot) throw new Error("Source has no registry-approved verified snapshot");
  if (!source.official || source.content_type !== "html") throw new Error("Verified snapshots require an official HTML source");
  if (snapshot.source_url !== source.url) throw new Error("Verified snapshot URL does not exactly match the registered source URL");
  if (snapshot.robots_status !== "not_found" || snapshot.verification_method !== "normalized_official_text") {
    throw new Error("Verified snapshot policy metadata is invalid");
  }
  assertOfficialUrl(snapshot.source_url, source.allowed_hosts);
  if (!dataDir) throw new Error("A data directory is required to load a verified snapshot");
  if (!/^source-snapshots\/[a-z0-9][a-z0-9._-]*\.html$/.test(snapshot.path)) {
    throw new Error("Verified snapshot path is not registry-approved");
  }

  const root = resolve(dataDir);
  const filePath = resolve(root, snapshot.path);
  if (!filePath.startsWith(`${root}${sep}`)) throw new Error("Verified snapshot path escapes the data directory");
  const buffer = readFileSync(filePath);
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_SOURCE_BYTES) {
    throw new Error("Verified snapshot is empty or exceeds the 8 MiB safety limit");
  }
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  if (sha256 !== snapshot.sha256) throw new Error("Verified snapshot SHA-256 hash does not match the registry");

  const sanitized = sanitizeHtml(buffer.toString("utf8"), source.selectors.content);
  if (!sanitized.text) throw new Error("Verified snapshot contained no extractable text");
  return {
    html: sanitized.html,
    text: sanitized.text,
    contentHash: hashContent(sanitized.text),
    retrievedAt: snapshot.retrieved_at,
    sha256,
  };
}

export function loadSourceRegistry(filePath: string): SourceRegistry {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  const result = SourceRegistrySchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(`Invalid source registry: ${result.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  for (const source of result.data.sources) {
    for (const pattern of Object.values(source.patterns)) {
      try {
        new RegExp(pattern);
      } catch {
        throw new Error(`Invalid extraction pattern for source ${source.id}`);
      }
    }
    if (!source.official) continue;
    assertOfficialUrl(source.url, source.allowed_hosts);
  }
  return result.data;
}

export function loadEffectiveSourceRegistry(registryPath: string, generated?: SourceRegistry): SourceRegistry {
  const registry = loadSourceRegistry(registryPath);
  if (!generated || generated.sources.length === 0) return registry;
  const sources = new Map(registry.sources.map(source => [source.id, source]));
  for (const source of generated.sources) {
    if (!sources.has(source.id)) sources.set(source.id, source);
  }
  const result = SourceRegistrySchema.safeParse({ ...registry, sources: [...sources.values()] });
  if (!result.success) {
    throw new Error(`Invalid effective source registry: ${result.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  for (const source of result.data.sources) {
    if (source.official) assertOfficialUrl(source.url, source.allowed_hosts);
  }
  return result.data;
}

export const SCHEDULE_INTERVAL_MS: Record<SourceRegistryEntry["schedule"], number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  yearly: 365 * 24 * 60 * 60 * 1000,
};

export function sourceIsDue(source: SourceRegistryEntry, now: Date, force = false): boolean {
  if (!source.enabled) return false;
  if (force || !source.fetch_state.last_checked_at) return true;
  const elapsed = now.getTime() - Date.parse(source.fetch_state.last_checked_at);
  const interval = SCHEDULE_INTERVAL_MS[source.schedule] ?? SCHEDULE_INTERVAL_MS.yearly;
  return elapsed >= interval;
}

function runRecord(source: SourceRegistryEntry, startedAt: string): SourceRun {
  return {
    id: `${source.id}-${startedAt}`,
    source_id: source.id,
    source_url: source.url,
    started_at: startedAt,
    finished_at: startedAt,
    status: "skipped",
    http_status: null,
    content_hash: null,
    record_counts: {},
    warnings: [],
    error: null,
  };
}

async function fetchWithConditionalRequests(
  source: SourceRegistryEntry,
  fetcher: Fetcher,
  requestDelayMs: number,
  force = false
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = source.url;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    assertOfficialUrl(currentUrl, source.allowed_hosts);
    const headers: Record<string, string> = {
      "User-Agent": source.robots_policy.user_agent,
      Accept: source.content_type === "pdf"
        ? "application/pdf,*/*"
        : source.content_type === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document,*/*"
          : source.content_type === "doc"
            ? "application/msword,*/*"
            : "text/html,application/xhtml+xml,*/*",
    };
    if (!force && source.fetch_state.etag) headers["If-None-Match"] = source.fetch_state.etag;
    if (!force && source.fetch_state.last_modified) headers["If-Modified-Since"] = source.fetch_state.last_modified;

    const response = await fetcher(currentUrl, { headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new HttpError(response.status);
      if (redirectCount === MAX_REDIRECTS) throw new Error("Too many official-source redirects");
      currentUrl = new URL(location, currentUrl).toString();
      await sleep(Math.min(requestDelayMs, 1000));
      continue;
    }
    return { response, finalUrl: currentUrl };
  }
  throw new Error("Official-source redirect loop");
}

export async function checkSource(
  source: SourceRegistryEntry,
  options: SourceCheckOptions = {}
): Promise<SourceCheckResult> {
  const now = options.now ?? (() => new Date());
  const fetcher = options.fetcher ?? defaultFetcher;
  const startedAt = now().toISOString();
  const run = runRecord(source, startedAt);
  let httpStatus: number | null = null;
  let verifiedSnapshot: VerifiedSnapshotContent | null = null;

  try {
    if (!source.enabled) {
      run.warnings.push("Source is disabled");
      run.finished_at = now().toISOString();
      return { run, html: null, text: "", contentHash: null, finalUrl: source.url, etag: null, lastModified: null };
    }
    if (!source.official) throw new Error("Source is not marked official and registry-approved");
    assertOfficialUrl(source.url, source.allowed_hosts);

    let robots: { allowed: boolean; crawlDelayMs: number };
    try {
      robots = await checkRobots(source.url, source.robots_policy.user_agent, fetcher, source.robots_policy.respect);
    } catch (error) {
      if (!source.verified_snapshot || !isNetworkFetchError(error)) throw error;
      verifiedSnapshot = loadVerifiedSnapshot(source, options.dataDir);
      robots = { allowed: true, crawlDelayMs: 0 };
      run.warnings.push(`Live robots.txt was unreachable; used its registry-verified not_found status from the normalized official-text snapshot retrieved at ${verifiedSnapshot.retrievedAt} (SHA-256 ${verifiedSnapshot.sha256} verified).`);
    }
    if (!robots.allowed) {
      run.status = "robots_denied";
      run.error = "robots.txt disallows this source";
      run.finished_at = now().toISOString();
      return { run, html: null, text: "", contentHash: null, finalUrl: source.url, etag: null, lastModified: null };
    }

    const requestDelayMs = Math.max(source.robots_policy.request_delay_ms, robots.crawlDelayMs);
    await sleep(Math.min(requestDelayMs, 1000));
    let fetched: { response: Response; finalUrl: string };
    try {
      fetched = await fetchWithConditionalRequests(source, fetcher, requestDelayMs, options.force);
    } catch (error) {
      if (!source.verified_snapshot || !isNetworkFetchError(error)) throw error;
      verifiedSnapshot ??= loadVerifiedSnapshot(source, options.dataDir);
      run.warnings.push(`Live page fetch failed; used the normalized official-text snapshot retrieved at ${verifiedSnapshot.retrievedAt} from ${verifiedSnapshot.sha256} after SHA-256 verification. Official provenance remains ${source.url}.`);
      run.content_hash = verifiedSnapshot.contentHash;
      run.status = source.fetch_state.content_hash === verifiedSnapshot.contentHash && !options.force ? "unchanged" : "success";
      run.finished_at = now().toISOString();
      return {
        run,
        html: verifiedSnapshot.html,
        text: verifiedSnapshot.text,
        contentHash: verifiedSnapshot.contentHash,
        finalUrl: source.url,
        etag: null,
        lastModified: null,
      };
    }
    const { response, finalUrl } = fetched;
    httpStatus = response.status;
    run.http_status = response.status;

    if (response.status === 304) {
      run.status = "unchanged";
      run.content_hash = source.fetch_state.content_hash;
      run.finished_at = now().toISOString();
      return {
        run,
        html: null,
        text: "",
        contentHash: source.fetch_state.content_hash,
        finalUrl,
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
      };
    }
    if (!response.ok) throw new HttpError(response.status);

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_SOURCE_BYTES) throw new Error("Official source exceeds the 8 MiB safety limit");
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > MAX_SOURCE_BYTES) throw new Error("Official source exceeds the 8 MiB safety limit");
    if (buffer.byteLength === 0) throw new Error("Official source returned empty content");

    let html: string | null = null;
    let text: string;
    if (source.content_type === "pdf" || source.content_type === "docx" || source.content_type === "doc") {
      text = await extractDocumentText(buffer, source.content_type);
    } else {
      const sanitized = sanitizeHtml(buffer.toString("utf8"), source.selectors.content);
      html = sanitized.html;
      text = sanitized.text;
    }
    if (!text) throw new Error("Official source contained no extractable text");

    const contentHash = hashContent(text);
    run.content_hash = contentHash;
    if (source.fetch_state.content_hash === contentHash && !options.force) {
      run.status = "unchanged";
    } else {
      run.status = "success";
    }
    run.finished_at = now().toISOString();
    return {
      run,
      html,
      text,
      contentHash,
      finalUrl,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
    };
  } catch (error) {
    run.status = "failed";
    run.http_status = httpStatus;
    run.error = error instanceof Error ? error.message : "Unknown source failure";
    run.finished_at = now().toISOString();
    return { run, html: null, text: "", contentHash: null, finalUrl: source.url, etag: null, lastModified: null };
  }
}

export async function checkSources(
  registry: SourceRegistry,
  options: SourceCheckOptions = {}
): Promise<SourceCheckSummary> {
  const now = options.now ?? (() => new Date());
  const results: SourceCheckResult[] = [];
  const runs: SourceRun[] = [];
  const changes: string[] = [];

  for (const source of registry.sources) {
    if (!sourceIsDue(source, now(), options.force)) {
      const run = runRecord(source, now().toISOString());
      run.warnings.push(source.enabled ? "Source is not due on its configured schedule" : "Source is disabled");
      run.finished_at = now().toISOString();
      runs.push(run);
      continue;
    }

    const result = await checkSource(source, options);
    results.push(result);
    runs.push(result.run);
    if (result.run.status === "success") changes.push(`${source.name}: content changed`);
    if (result.run.status !== "success" && result.run.status !== "unchanged") {
      console.error(`Source check failed for ${source.name}: ${result.run.error}`);
    }
    if (source.robots_policy.request_delay_ms > 0) await sleep(source.robots_policy.request_delay_ms);
  }

  return {
    hasChanges: changes.length > 0,
    changesSummary: changes.join("\n"),
    runs,
    results,
  };
}
