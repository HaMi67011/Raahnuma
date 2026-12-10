import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CurriculumDiscipline } from '@raahnuma/schema';
import { readGeneratedCatalog, type PublishedCatalog } from '@raahnuma/pipeline';
import { seedDegrees, seedUniversities } from '@raahnuma/content';
import { buildDegreeCatalogPayload, DEGREE_CATALOG_PAGE_SIZE } from './degree-catalog';

const trust = {
  source_url: 'https://www.hec.gov.pk/curriculum',
  source_title: 'HEC Revised Curriculum',
  last_verified: '2026-11-25T00:00:00.000Z',
  verified_by: 'official-source-pipeline',
  status: 'VERIFIED' as const,
  confidence: 'high' as const,
  retrieved_on: '2026-11-25T00:00:00.000Z',
  snapshot_ref: 'a'.repeat(64),
};

function discipline(name: string, degreeLevels: string[] = []): CurriculumDiscipline {
  return {
    id: `curr_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name,
    revision_year: 2025,
    degree_levels: degreeLevels,
    curriculum_url: 'https://www.hec.gov.pk/curriculum.pdf',
    draft: false,
    trust,
  };
}

const catalog: PublishedCatalog = {
  universities: seedUniversities,
  degrees: seedDegrees,
  curriculumDisciplines: [
    discipline('Fine Arts', ['BFA', 'MFA']),
    discipline('Nursing', ['BSN', 'MSN']),
    discipline('Physics', ['BS', 'MS']),
    discipline('Business Administration'),
    discipline('Computer Science'),
    discipline('Civil Engineering'),
  ],
  curriculumDetails: [],
  programOfferings: [],
  deadlines: [],
  meritRecords: [],
  sourceRuns: [],
  unmappedPrograms: [],
  universitySources: { version: 1, updated_at: '2026-11-25T00:00:00.000Z', sources: [] },
};

describe('degree catalog payload', () => {
  it('includes every discipline and reports broad field coverage', () => {
    const payload = buildDegreeCatalogPayload(catalog, {}, new Date('2026-11-26T00:00:00.000Z'));

    expect(payload.summary.catalogTotal).toBe(6);
    expect(payload.summary.total).toBe(6);
    expect(payload.summary.fieldsRepresented).toBe(6);
    expect(payload.fields.find(field => field.id === 'arts_humanities')?.count).toBe(1);
    expect(payload.fields.find(field => field.id === 'medical_health')?.count).toBe(1);
    expect(payload.fields.find(field => field.id === 'natural_sciences')?.count).toBe(1);
    expect(payload.entries.map(entry => entry.name)).toContain('Fine Arts');
    expect(payload.entries.map(entry => entry.name)).toContain('Nursing');
  });

  it('filters by field, search text, and explicitly stated degree level', () => {
    const medical = buildDegreeCatalogPayload(catalog, { field: 'medical_health' });
    expect(medical.entries.map(entry => entry.name)).toEqual(['Nursing']);

    const search = buildDegreeCatalogPayload(catalog, { q: 'fine arts' });
    expect(search.entries.map(entry => entry.name)).toEqual(['Fine Arts']);

    const level = buildDegreeCatalogPayload(catalog, { level: 'bsn' });
    expect(level.entries.map(entry => entry.name)).toEqual(['Nursing']);
  });

  it('paginates without dropping records', () => {
    const first = buildDegreeCatalogPayload(catalog, { page: 1 });
    const second = buildDegreeCatalogPayload(catalog, { page: 2 });

    expect(first.pagination.pageSize).toBe(DEGREE_CATALOG_PAGE_SIZE);
    expect(first.pagination.totalPages).toBe(1);
    expect(second.query.page).toBe(1);
    expect(second.entries).toHaveLength(6);
  });

  it('covers broad fields in the real generated HEC catalog', () => {
    const actualCatalog = readGeneratedCatalog(resolve(process.cwd(), '../../data'));
    const payload = buildDegreeCatalogPayload(actualCatalog);

    expect(payload.summary.catalogTotal).toBeGreaterThanOrEqual(100);
    for (const field of ['arts_humanities', 'medical_health', 'natural_sciences', 'business', 'engineering']) {
      expect(payload.fields.find(item => item.id === field)?.count).toBeGreaterThan(0);
    }
    expect(payload.fields.find(item => item.id === 'other')?.count).toBeLessThanOrEqual(5);
    for (const name of ['Fine Arts', 'Nursing', 'Physics', 'Business Administration']) {
      expect(actualCatalog.curriculumDisciplines.some(discipline => discipline.name === name)).toBe(true);
    }
  });
});
