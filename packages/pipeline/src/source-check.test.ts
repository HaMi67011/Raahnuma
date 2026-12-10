import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceRegistrySchema, type SourceRegistry, type SourceRegistryEntry } from "@raahnuma/schema";
import { hashContent, sanitizeHtml } from "./normalization";
import { assertOfficialUrl, robotsAllows, robotsCrawlDelay } from "./robots";
import { checkSource, checkSources, loadEffectiveSourceRegistry, loadSourceRegistry, sourceIsDue } from "./source-check";
import type { Fetcher } from "./types";

const NOW = new Date("2026-11-25T12:00:00.000Z");
const tempDirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of tempDirs.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function makeSource(overrides: Partial<SourceRegistryEntry> = {}): SourceRegistryEntry {
  return SourceRegistrySchema.parse({
    version: 1,
    updated_at: NOW.toISOString(),
    sources: [{
      id: "test-source",
      name: "Test Source",
      url: "https://www.example.edu.pk/admissions",
      source_type: "university_admissions",
      university_id: "nust",
      enabled: true,
      schedule: "daily",
      content_type: "html",
      official: true,
      allowed_hosts: ["example.edu.pk"],
      selectors: { content: "main, body", program_links: "a[href]" },
      patterns: {},
      robots_policy: {
        respect: true,
        user_agent: "RaahnumaTestBot/1.0",
        request_delay_ms: 0,
      },
      fetch_state: {
        etag: null,
        last_modified: null,
        last_checked_at: null,
        content_hash: null,
      },
      ...overrides,
    }],
  }).sources[0];
}

function robotsResponse(body = "User-agent: *\nAllow: /", status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/plain" } });
}

function networkFetchError(): TypeError {
  return new TypeError("fetch failed", { cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } });
}

function snapshotFixture(html: string, overrides: Partial<SourceRegistryEntry> = {}): { source: SourceRegistryEntry; dataDir: string } {
  const dataDir = mkdtempSync(join(tmpdir(), "raahnuma-snapshot-test-"));
  tempDirs.push(dataDir);
  mkdirSync(join(dataDir, "source-snapshots"), { recursive: true });
  const relativePath = "source-snapshots/test-source.html";
  writeFileSync(join(dataDir, relativePath), html);
  const source = makeSource(overrides);
  return {
    dataDir,
    source: makeSource({
      ...overrides,
      verified_snapshot: {
        path: relativePath,
        sha256: createHash("sha256").update(html).digest("hex"),
        retrieved_at: "2026-11-25T10:00:00.000Z",
        source_url: source.url,
        robots_status: "not_found",
        verification_method: "normalized_official_text",
        notes: "Verified official text for source-check regression coverage.",
      },
    }),
  };
}

describe("official URL and robots policy", () => {
  it("allows only approved HTTPS hosts and subdomains", () => {
    expect(assertOfficialUrl("https://admission.example.edu.pk/program", ["example.edu.pk"]).hostname)
      .toBe("admission.example.edu.pk");
    expect(() => assertOfficialUrl("https://example.edu.pk.evil.test/program", ["example.edu.pk"]))
      .toThrow("Source host is not registry-approved");
    expect(() => assertOfficialUrl("http://example.edu.pk/program", ["example.edu.pk"]))
      .toThrow("Official sources must use HTTPS");
    expect(() => assertOfficialUrl("https://user:pass@example.edu.pk/program", ["example.edu.pk"]))
      .toThrow("without credentials");
  });

  it("selects the specific user-agent group and longest matching rule", () => {
    const robots = [
      "User-agent: *",
      "Disallow: /private",
      "Crawl-delay: 9",
      "User-agent: RaahnumaTestBot",
      "Disallow: /private",
      "Allow: /private/public",
      "Crawl-delay: 2",
    ].join("\n");

    expect(robotsAllows(robots, "https://example.edu.pk/private/public/page", "RaahnumaTestBot/1.0")).toBe(true);
    expect(robotsAllows(robots, "https://example.edu.pk/private/secret", "RaahnumaTestBot/1.0")).toBe(false);
    expect(robotsAllows(robots, "https://example.edu.pk/private/secret", "OtherBot/1.0")).toBe(false);
    expect(robotsCrawlDelay(robots, "RaahnumaTestBot/1.0")).toBe(2000);
    expect(robotsCrawlDelay(robots, "OtherBot/1.0")).toBe(9000);
  });

  it("uses conservative denial when robots.txt is unavailable", async () => {
    const source = makeSource();
    const fetcher: Fetcher = vi.fn(async () => robotsResponse("Unavailable", 503));
    const result = await checkSource(source, { fetcher, now: () => NOW });

    expect(result.run.status).toBe("robots_denied");
    expect(result.run.error).toContain("robots.txt disallows");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("conditional source checking", () => {
  it("sends stored validators and records an unchanged 304 response", async () => {
    const source = makeSource({
      fetch_state: {
        etag: '"old-version"',
        last_modified: "Wed, 25 Nov 2026 10:00:00 GMT",
        last_checked_at: "2026-11-24T12:00:00.000Z",
        content_hash: "b".repeat(64),
      },
    });
    const fetcher: Fetcher = vi.fn(async (url, init) => {
      if (url.endsWith("/robots.txt")) return robotsResponse();
      expect(new Headers(init?.headers).get("If-None-Match")).toBe('"old-version"');
      expect(new Headers(init?.headers).get("If-Modified-Since")).toBe("Wed, 25 Nov 2026 10:00:00 GMT");
      return new Response(null, {
        status: 304,
        headers: { ETag: '"new-version"', "Last-Modified": "Wed, 25 Nov 2026 11:00:00 GMT" },
      });
    });
    const result = await checkSource(source, { fetcher, now: () => NOW });

    expect(result.run.status).toBe("unchanged");
    expect(result.run.http_status).toBe(304);
    expect(result.contentHash).toBe("b".repeat(64));
    expect(result.etag).toBe('"new-version"');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("stops before fetching a page disallowed by robots.txt", async () => {
    const source = makeSource();
    const fetcher: Fetcher = vi.fn(async () => robotsResponse("User-agent: *\nDisallow: /admissions"));
    const result = await checkSource(source, { fetcher, now: () => NOW });

    expect(result.run.status).toBe("robots_denied");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("https://www.example.edu.pk/robots.txt", expect.any(Object));
  });

  it("rejects redirects to non-approved hosts", async () => {
    const source = makeSource();
    const fetcher: Fetcher = vi.fn(async (url) => {
      if (url.endsWith("/robots.txt")) return robotsResponse();
      return new Response(null, { status: 302, headers: { Location: "https://evil.test/admissions" } });
    });
    const result = await checkSource(source, { fetcher, now: () => NOW });

    expect(result.run.status).toBe("failed");
    expect(result.run.error).toContain("Source host is not registry-approved");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("recognizes identical normalized content without a conditional response", async () => {
    const html = "<main><script>tracking()</script><p>Admissions close 19 Nov 2026</p></main>";
    const source = makeSource({
      fetch_state: {
        etag: null,
        last_modified: null,
        last_checked_at: "2026-11-24T12:00:00.000Z",
        content_hash: hashContent(sanitizeHtml(html, "main, body").text),
      },
    });
    const fetcher: Fetcher = vi.fn(async (url) => url.endsWith("/robots.txt")
      ? robotsResponse()
      : new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }));
    const result = await checkSource(source, { fetcher, now: () => NOW });

    expect(result.run.status).toBe("unchanged");
    expect(result.text).toContain("Admissions close 19 Nov 2026");
    expect(result.text).not.toContain("tracking");

    const forced = await checkSource(source, { fetcher, now: () => NOW, force: true });
    expect(forced.run.status).toBe("success");
  });
});

describe("verified official-text snapshots", () => {
  it("uses an exact-URL hash-verified snapshot only after live network failures", async () => {
    const { source, dataDir } = snapshotFixture("<main><h1>Spring 2027 Admissions</h1><p>Last date: 21 Dec 2026</p></main>");
    const fetcher: Fetcher = vi.fn(async () => { throw networkFetchError(); });
    const result = await checkSource(source, { fetcher, dataDir, now: () => NOW, force: true });

    expect(result.run.status).toBe("success");
    expect(result.run.http_status).toBeNull();
    expect(result.finalUrl).toBe(source.url);
    expect(result.text).toContain("Last date: 21 Dec 2026");
    expect(result.run.warnings.join(" ")).toContain("SHA-256");
    expect(result.run.warnings.join(" ")).toContain(source.verified_snapshot?.retrieved_at);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("prefers a successful live page over the verified snapshot", async () => {
    const { source, dataDir } = snapshotFixture("<main><p>Snapshot text</p></main>");
    const fetcher: Fetcher = vi.fn(async (url) => url.endsWith("/robots.txt")
      ? robotsResponse("Not found", 404)
      : new Response("<main><p>Live official text</p></main>"));
    const result = await checkSource(source, { fetcher, dataDir, now: () => NOW, force: true });

    expect(result.run.status).toBe("success");
    expect(result.text).toContain("Live official text");
    expect(result.text).not.toContain("Snapshot text");
    expect(result.run.warnings).toEqual([]);
  });

  it("does not bypass HTTP failures or a live robots denial", async () => {
    const { source, dataDir } = snapshotFixture("<main><p>Snapshot text</p></main>");
    const unavailable: Fetcher = vi.fn(async (url) => url.endsWith("/robots.txt")
      ? robotsResponse("Not found", 404)
      : new Response("Unavailable", { status: 503 }));
    const failed = await checkSource(source, { fetcher: unavailable, dataDir, now: () => NOW, force: true });
    const denied: Fetcher = vi.fn(async () => robotsResponse("User-agent: *\nDisallow: /admissions"));
    const blocked = await checkSource(source, { fetcher: denied, dataDir, now: () => NOW, force: true });

    expect(failed.run.status).toBe("failed");
    expect(failed.run.http_status).toBe(503);
    expect(failed.run.error).toBe("Official source returned HTTP 503");
    expect(blocked.run.status).toBe("robots_denied");
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it("rejects a snapshot whose hash or exact source URL does not match", async () => {
    const { source, dataDir } = snapshotFixture("<main><p>Verified text</p></main>");
    const fetcher: Fetcher = vi.fn(async () => { throw networkFetchError(); });
    const wrongHash = {
      ...source,
      verified_snapshot: { ...source.verified_snapshot!, sha256: "f".repeat(64) },
    };
    const hashResult = await checkSource(wrongHash, { fetcher, dataDir, now: () => NOW, force: true });

    expect(hashResult.run.status).toBe("failed");
    expect(hashResult.run.error).toContain("SHA-256 hash does not match");
    expect(() => makeSource({
      verified_snapshot: { ...source.verified_snapshot!, source_url: "https://www.example.edu.pk/other" },
    })).toThrow("must exactly match");
  });
});

describe("registry scheduling and failure isolation", () => {
  it("honors daily, weekly, and yearly schedules unless forced", () => {
    const daily = makeSource({
      schedule: "daily",
      fetch_state: { etag: null, last_modified: null, last_checked_at: "2026-11-24T12:00:00.000Z", content_hash: null },
    });
    const weekly = makeSource({
      id: "weekly",
      schedule: "weekly",
      fetch_state: { etag: null, last_modified: null, last_checked_at: "2026-11-24T12:00:00.000Z", content_hash: null },
    });
    const yearlyRecent = makeSource({
      id: "yearly-recent",
      schedule: "yearly",
      fetch_state: { etag: null, last_modified: null, last_checked_at: "2026-01-01T12:00:00.000Z", content_hash: null },
    });
    const yearlyDue = makeSource({
      id: "yearly-due",
      schedule: "yearly",
      fetch_state: { etag: null, last_modified: null, last_checked_at: "2025-11-24T12:00:00.000Z", content_hash: null },
    });

    expect(sourceIsDue(daily, NOW)).toBe(true);
    expect(sourceIsDue(weekly, NOW)).toBe(false);
    expect(sourceIsDue(weekly, NOW, true)).toBe(true);
    expect(sourceIsDue(yearlyRecent, NOW)).toBe(false);
    expect(sourceIsDue(yearlyRecent, NOW, true)).toBe(true);
    expect(sourceIsDue(yearlyDue, NOW)).toBe(true);
    expect(sourceIsDue({ ...weekly, enabled: false }, NOW, true)).toBe(false);
  });

  it("isolates an unavailable source while continuing with the next source", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = makeSource({ id: "failing", name: "Failing source" });
    const working = makeSource({
      id: "working",
      name: "Working source",
      url: "https://nust.edu.pk/admissions",
      allowed_hosts: ["nust.edu.pk"],
    });
    const registry: SourceRegistry = { version: 1, updated_at: NOW.toISOString(), sources: [failing, working] };
    const fetcher: Fetcher = vi.fn(async (url) => {
      if (url.endsWith("/robots.txt")) return robotsResponse();
      if (url === failing.url) return new Response("Unavailable", { status: 503 });
      return new Response("<main><p>Fall 2026 admissions are open</p></main>", { status: 200 });
    });
    const summary = await checkSources(registry, { fetcher, now: () => NOW, force: true });

    expect(summary.runs.map(run => run.status)).toEqual(["failed", "success"]);
    expect(summary.runs[0].error).toBe("Official source returned HTTP 503");
    expect(summary.results[1].text).toContain("Fall 2026 admissions are open");
    expect(summary.hasChanges).toBe(true);
  });

  it("merges generated official sources while preserving static registry entries", () => {
    const directory = mkdtempSync(join(tmpdir(), "raahnuma-effective-registry-test-"));
    tempDirs.push(directory);
    const registryPath = join(directory, "source-registry.json");
    const staticSource = makeSource();
    writeFileSync(registryPath, JSON.stringify({ version: 1, updated_at: NOW.toISOString(), sources: [staticSource] }));
    const academic = makeSource({
      id: "generated-academic",
      name: "Official examination policy",
      url: "https://www.example.edu.pk/exam-policy",
      source_type: "university_academics",
      schedule: "weekly",
    });
    const effective = loadEffectiveSourceRegistry(registryPath, {
      version: 1,
      updated_at: NOW.toISOString(),
      sources: [
        { ...staticSource, url: "https://evil.test/override" },
        academic,
      ],
    });

    expect(effective.sources).toHaveLength(2);
    expect(effective.sources.find(source => source.id === staticSource.id)?.url).toBe(staticSource.url);
    expect(effective.sources.find(source => source.id === academic.id)?.source_type).toBe("university_academics");
    expect(() => loadEffectiveSourceRegistry(registryPath, {
      version: 1,
      updated_at: NOW.toISOString(),
      sources: [{ ...academic, url: "https://evil.test/policy" }],
    })).toThrow("Source host is not registry-approved");
  });

  it("rejects unknown registry source types before any network request", () => {
    const directory = mkdtempSync(join(tmpdir(), "raahnuma-registry-test-"));
    tempDirs.push(directory);
    const registryPath = join(directory, "source-registry.json");
    writeFileSync(registryPath, JSON.stringify({
      version: 1,
      updated_at: NOW.toISOString(),
      sources: [{
        ...makeSource(),
        source_type: "rss",
      }],
    }));

    expect(() => loadSourceRegistry(registryPath)).toThrow("Invalid source registry");
  });
});
