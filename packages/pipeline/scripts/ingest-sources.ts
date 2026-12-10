import { runIngestion } from "../src/ingest";

async function main(): Promise<void> {
  const report = await runIngestion({ force: process.argv.includes("--force") });
  for (const run of report.runs) {
    const details = run.error ? ` — ${run.error}` : "";
    console.log(`${run.source_id}: ${run.status}${details}`);
    for (const warning of run.warnings) console.warn(`  ${warning}`);
  }
  console.log(`Changed files: ${report.changedFiles.length ? report.changedFiles.join(", ") : "none"}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
