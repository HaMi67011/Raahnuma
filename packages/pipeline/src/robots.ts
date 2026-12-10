import type { Fetcher } from "./types";

interface RobotsRules {
  groups: Array<{ agents: string[]; rules: Array<{ path: string; allow: boolean }>; crawlDelay: number | null }>;
}

export function assertOfficialUrl(rawUrl: string, allowedHosts: readonly string[]): URL {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Official sources must use HTTPS without credentials or non-standard ports");
  }

  const hostname = url.hostname.toLowerCase();
  const allowed = allowedHosts.some(host => {
    const normalized = host.toLowerCase().replace(/^\./, "");
    return hostname === normalized || hostname.endsWith(`.${normalized}`);
  });
  if (!allowed) {
    throw new Error(`Source host is not registry-approved: ${hostname}`);
  }
  return url;
}

function parseRobots(text: string): RobotsRules {
  const groups: RobotsRules["groups"] = [];
  let current: RobotsRules["groups"][number] | null = null;
  let expectsRule = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      if (!current || expectsRule) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      expectsRule = false;
    } else if (current && (key === "allow" || key === "disallow")) {
      current.rules.push({ path: value, allow: key === "allow" });
      expectsRule = true;
    } else if (current && key === "crawl-delay") {
      const delay = Number(value);
      if (Number.isFinite(delay) && delay >= 0) current.crawlDelay = delay * 1000;
    }
  }

  return { groups };
}

function matchingGroup(rules: RobotsRules, userAgent: string): RobotsRules["groups"][number] | null {
  const product = userAgent.split("/")[0].toLowerCase();
  let best: { group: RobotsRules["groups"][number]; score: number } | null = null;
  for (const group of rules.groups) {
    const score = group.agents.reduce((bestScore, agent) => {
      if (agent === "*") return Math.max(bestScore, 1);
      return product.includes(agent) ? Math.max(bestScore, agent.length + 1) : bestScore;
    }, 0);
    if (score > 0 && (!best || score > best.score)) best = { group, score };
  }
  return best?.group ?? null;
}

export function robotsAllows(rulesText: string, targetUrl: string, userAgent: string): boolean {
  const target = new URL(targetUrl);
  const group = matchingGroup(parseRobots(rulesText), userAgent);
  if (!group) return true;

  let decision: { allow: boolean; specificity: number } | null = null;
  for (const rule of group.rules) {
    if (!rule.path) continue;
    const matches = target.pathname.startsWith(rule.path);
    if (!matches) continue;
    const specificity = rule.path.replace(/\*/g, "").length;
    if (!decision || specificity > decision.specificity || (specificity === decision.specificity && rule.allow)) {
      decision = { allow: rule.allow, specificity };
    }
  }
  return decision?.allow ?? true;
}

export function robotsCrawlDelay(rulesText: string, userAgent: string): number | null {
  return matchingGroup(parseRobots(rulesText), userAgent)?.crawlDelay ?? null;
}

export async function checkRobots(
  targetUrl: string,
  userAgent: string,
  fetcher: Fetcher,
  respect = true
): Promise<{ allowed: boolean; crawlDelayMs: number }> {
  if (!respect) return { allowed: true, crawlDelayMs: 0 };
  const target = new URL(targetUrl);
  const robotsUrl = `${target.origin}/robots.txt`;
  const response = await fetcher(robotsUrl, {
    headers: { "User-Agent": userAgent, Accept: "text/plain" },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status === 404 || response.status === 410) return { allowed: true, crawlDelayMs: 0 };
  if (!response.ok) return { allowed: false, crawlDelayMs: 0 };
  const text = await response.text();
  return {
    allowed: robotsAllows(text, targetUrl, userAgent),
    crawlDelayMs: robotsCrawlDelay(text, userAgent) ?? 0,
  };
}
