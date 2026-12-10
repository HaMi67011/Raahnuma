import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { findDataDir } from "../src/ingest";
import { runAnnualUniversityScrape } from "../src/university-scraper";

function loadEnv(): void {
  let curr = process.cwd();
  for (let i = 0; i < 4; i++) {
    const envFile = join(curr, ".env");
    if (existsSync(envFile)) {
      const lines = readFileSync(envFile, "utf8").split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (match && !process.env[match[1]]) {
          process.env[match[1]] = (match[2] ?? "").replace(/^['"]|['"]$/g, "");
        }
      }
      break;
    }
    curr = dirname(curr);
  }
}

function parseArgs(argv: string[]) {
  const force = argv.includes("--force");
  const retryUnreachable = argv.includes("--retry-unreachable");
  const refreshHecCurricula = !argv.includes("--no-hec");
  const syncSupabase = argv.includes("--sync-supabase");

  const uniArg = argv.find(a => a.startsWith("--university="));
  const universityIds = uniArg
    ? uniArg.slice("--university=".length).split(",").map(s => s.trim()).filter(Boolean)
    : undefined;

  const maxArg = argv.find(a => a.startsWith("--max="));
  const maxUniversities = maxArg ? Number(maxArg.slice("--max=".length)) : undefined;

  const concArg = argv.find(a => a.startsWith("--concurrency="));
  const concurrency = concArg ? Number(concArg.slice("--concurrency=".length)) : 12;

  return {
    force,
    retryUnreachable,
    refreshHecCurricula,
    syncSupabase,
    universityIds,
    maxUniversities: Number.isFinite(maxUniversities) ? maxUniversities : undefined,
    concurrency: Number.isFinite(concurrency) ? concurrency : 12,
  };
}

async function main(): Promise<void> {
  loadEnv();
  const dataDir = findDataDir(process.cwd());
  const opts = parseArgs(process.argv.slice(2));

  console.log("=== Raahnuma Annual University & HEC Web Scraper ===");
  console.log(`Data directory: ${dataDir}`);
  console.log(`Mode: ${opts.force ? "FORCE refresh all" : "Annual cadence (365 days — skips fresh records)"}`);

  const report = await runAnnualUniversityScrape({
    dataDir,
    ...opts,
  });

  console.log("\n=== Scrape Summary ===");
  console.log(`  Registry file:         ${report.registryPath}`);
  console.log(`  Total universities:    ${report.totalUniversities}`);
  console.log(`  Due / processed now:   ${report.dueUniversities}`);
  console.log(`  Skipped (fresh < 1yr): ${report.skippedFresh}`);
  console.log(`  Scraped (data found):  ${report.scrapedCount}`);
  console.log(`  Partial (site ok):     ${report.partialCount}`);
  console.log(`  Unreachable/blocked:   ${report.unreachableCount}`);
  console.log(`  Robots denied:         ${report.robotsDeniedCount}`);
  console.log(`  Offerings w/ courses:  ${report.offeringsWithCourses}`);
  console.log(`  Offerings w/ fees:     ${report.offeringsWithFees}`);
  console.log(`  Total deadlines:       ${report.deadlinesTotal}`);
  console.log(`  HEC curricula updated: ${report.hecCurriculaUpdated}`);
}

main().catch(err => {
  console.error("Annual university scrape failed:", err);
  process.exitCode = 1;
});
