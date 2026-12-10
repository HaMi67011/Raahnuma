import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  CareerSchema,
  CareerProfileSchema,
  DegreeSchema,
  DomainSchema,
  EntryTestSchema,
  UniversitySchema,
  UniversityWebsiteRegistrySchema,
} from '@raahnuma/schema';
import { loadContent } from '../src/index';

const schemas = {
  careers: CareerSchema,
  careerProfiles: CareerProfileSchema,
  degrees: DegreeSchema,
  domains: DomainSchema,
  entryTests: EntryTestSchema,
  universities: UniversitySchema,
} as const;

const errors: string[] = [];
const dataDir = resolve(process.cwd(), '../../data');

function validateRecord(collection: string, record: unknown, index: number, source: string) {
  const schema = schemas[collection as keyof typeof schemas];
  if (!schema) {
    errors.push(`${source}: unknown content collection ${collection}`);
    return;
  }
  const result = schema.safeParse(record);
  if (!result.success) {
    for (const issue of result.error.issues) {
      errors.push(`${source}: ${collection}[${index}].${issue.path.join('.')}: ${issue.message}`);
    }
  }
}

async function main() {
  const content = await loadContent();
  for (const collection of Object.keys(schemas) as Array<keyof typeof schemas>) {
    content[collection].forEach((record, index) => validateRecord(collection, record, index, 'seed'));
  }

  if (requireExists(dataDir)) {
    for (const file of readdirSync(dataDir).filter(name => name.endsWith('.json'))) {
      if (file === 'source-registry.json' || file === 'degree-aliases.json' || file === 'curriculum-aliases.json' || file === 'browser-extracted-universities.json') continue;
      if (file === 'university-website-records.json') {
        try {
          const parsed = UniversityWebsiteRegistrySchema.safeParse(JSON.parse(readFileSync(join(dataDir, file), 'utf8')));
          if (!parsed.success) {
            for (const issue of parsed.error.issues) {
              errors.push(`${file}: ${issue.path.join('.')}: ${issue.message}`);
            }
          }
        } catch (error) {
          errors.push(`${file}: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
        }
        continue;
      }
      try {
        const data: unknown = JSON.parse(readFileSync(join(dataDir, file), 'utf8'));
        if (Array.isArray(data)) {
          for (const record of data) {
            const collection = Array.isArray(record) && typeof record[0] === 'string'
              ? record[0].replace(/s$/, '')
              : file.replace(/\.json$/, '').replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
            validateRecord(collection, record, 0, file);
          }
        } else if (data && typeof data === 'object') {
          for (const [collection, records] of Object.entries(data)) {
            if (!Array.isArray(records)) continue;
            records.forEach((record, index) => validateRecord(collection, record, index, file));
          }
        }
      } catch (error) {
        errors.push(`${file}: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
      }
    }
  }

  const careerIds = new Set(content.careers.map(career => career.id));
  for (const profile of content.careerProfiles) {
    if (!careerIds.has(profile.career_id)) errors.push(`seed: profile references unknown career ${profile.career_id}`);
  }
  for (const career of content.careers) {
    for (const degreeId of career.related_degrees) {
      if (!content.degrees.some(degree => degree.id === degreeId)) {
        errors.push(`seed: career ${career.id} references unknown degree ${degreeId}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
    return;
  }
  console.log(`Content valid: ${content.careers.length} careers, ${content.degrees.length} degrees.`);
}

function requireExists(path: string) {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

void main();
