import { existsSync, readFileSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { readGeneratedCatalog } from "../src/catalog-validation";
import {
  syncCatalogToLocalDb,
  syncCatalogToSupabase,
  syncUniversityWebsiteRecordsToLocalDb,
  resolveDatabasePath,
} from "../src/db";
import { findDataDir } from "../src/ingest";
import { loadOrInitUniversityWebsiteRegistry } from "../src/university-scraper";

// Simple .env loader for CLI scripts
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

async function main(): Promise<void> {
  loadEnv();
  const dataDir = findDataDir(process.cwd());
  console.log(`Loading generated admissions catalog from ${dataDir}...`);
  const catalog = readGeneratedCatalog(dataDir);

  const dbPath = resolveDatabasePath(join(dataDir, "raahnuma.db"));
  console.log(`Syncing to local SQLite DB: ${dbPath}...`);
  const localStats = syncCatalogToLocalDb(catalog, dbPath);
  const websiteRegistry = loadOrInitUniversityWebsiteRegistry(dataDir, catalog, new Date());
  const syncedRecords = syncUniversityWebsiteRecordsToLocalDb(websiteRegistry.records, dbPath);
  console.log("Local SQLite DB synced successfully:");
  console.log(`  - Universities: ${localStats.universities}`);
  console.log(`  - University Website Records: ${syncedRecords}`);
  console.log(`  - Curriculum Disciplines: ${localStats.disciplines}`);
  console.log(`  - Curriculum Details: ${localStats.details}`);
  console.log(`  - Program Offerings: ${localStats.offerings}`);
  console.log(`  - Deadlines: ${localStats.deadlines}`);
  console.log(`  - Merit Records: ${localStats.meritRecords}`);

  console.log("\nAttempting sync to Supabase...");
  const supabaseResult = await syncCatalogToSupabase(catalog);
  if (supabaseResult.synced) {
    console.log("Supabase synced successfully:");
    console.log(`  - Universities: ${supabaseResult.universities}`);
    console.log(`  - Disciplines: ${supabaseResult.disciplines}`);
    console.log(`  - Offerings: ${supabaseResult.offerings}`);
  } else {
    console.log("Supabase notice:");
    for (const err of supabaseResult.errors) {
      console.log(`  ${err}`);
    }
    console.log("  (Note: Run supabase/migrations/003_catalog_schema.sql in Supabase SQL Editor to enable remote tables)");
  }
}

main().catch(err => {
  console.error("Database sync failed:", err);
  process.exitCode = 1;
});
