import { validateSources } from "../src/ingest";

async function main(): Promise<void> {
  const catalog = await validateSources();
  console.log([
    `Generated admissions valid: ${catalog.universities.length} universities`,
    `${catalog.curriculumDisciplines.length} curriculum disciplines`,
    `${catalog.programOfferings.length} program offerings`,
    `${catalog.deadlines.length} deadlines`,
    `${catalog.meritRecords.length} merit records`,
    `${catalog.unmappedPrograms.length} unmapped programs held for review.`,
  ].join(", "));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
