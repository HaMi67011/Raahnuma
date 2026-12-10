import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { UniversityWebsiteRegistrySchema } from '@raahnuma/schema';
import { readGeneratedCatalog, validateGeneratedCatalog } from '../src/catalog-validation';
import { runDataQualityTests, validateAllData } from '../src/validate';

const dataDir = resolve(process.cwd(), '../../data');
// These versioned configuration files have dedicated Zod validation.
const ingestionConfigurationFiles = new Set([
  'degree-aliases.json',
  'curriculum-aliases.json',
  'source-registry.json',
  'university-website-records.json',
  'browser-extracted-universities.json',
]);
const data: Record<string, unknown[]> = {};
const errors: string[] = [];

try {
  const files = readdirSync(dataDir).filter(file => file.endsWith('.json') && !ingestionConfigurationFiles.has(file));
  for (const file of files) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(dataDir, file), 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        errors.push(`${file}: expected an object of entity arrays`);
        continue;
      }
      for (const [entity, records] of Object.entries(parsed)) {
        if (!Array.isArray(records)) {
          errors.push(`${file}: ${entity} must be an array`);
          continue;
        }
        data[entity] = [...(data[entity] || []), ...records];
      }
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
    }
  }
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    errors.push(error instanceof Error ? error.message : 'Could not read admissions JSON data');
  }
}

let generatedOtherCount = 0;
try {
  const generated = readGeneratedCatalog(dataDir);
  errors.push(...validateGeneratedCatalog(generated));
  data.deadline = [...(data.deadline || []), ...generated.deadlines];
  data.meritRecord = [...(data.meritRecord || []), ...generated.meritRecords];
  generatedOtherCount = generated.universities.length
    + generated.curriculumDisciplines.length
    + generated.curriculumDetails.length
    + generated.degrees.length
    + generated.programOfferings.length
    + generated.sourceRuns.length
    + generated.unmappedPrograms.length
    + generated.universitySources.sources.length;
} catch (error) {
  errors.push(`generated: ${error instanceof Error ? error.message : 'Invalid generated catalog'}`);
}

const websiteRecordsPath = join(dataDir, 'university-website-records.json');
if (existsSync(websiteRecordsPath)) {
  try {
    const parsed = UniversityWebsiteRegistrySchema.safeParse(JSON.parse(readFileSync(websiteRecordsPath, 'utf8')));
    if (!parsed.success) {
      errors.push(...parsed.error.issues.map(issue => `university-website-records.${issue.path.join('.')}: ${issue.message}`));
    }
  } catch (error) {
    errors.push(`university-website-records.json: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
  }
}

const schemaResult = validateAllData(data);
const qualityResult = runDataQualityTests(data);
errors.push(...schemaResult.errors.map(error => `${error.entity}${error.field ? `.${error.field}` : ''}: ${error.message}`));
errors.push(...qualityResult.results.filter(result => !result.passed).map(result => `${result.test}: ${result.details || 'failed'}`));

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  const count = Object.values(data).reduce((sum, records) => sum + records.length, 0) + generatedOtherCount;
  const entityTypes = Object.keys(data).length + 8;
  console.log(`Admissions data valid: ${count} records across ${entityTypes} entity types.`);
}
