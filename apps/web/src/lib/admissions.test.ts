import { describe, expect, it } from 'vitest';
import {
  SourceRegistrySchema,
  type CurriculumDiscipline,
  type Deadline,
  type MeritRecord,
  type ProgramOffering,
  type SourceRegistryEntry,
  type SourceRun,
  type TrustFields,
  type University,
} from '@raahnuma/schema';
import { seedDegrees, seedUniversities } from '@raahnuma/content';
import type { PublishedCatalog } from '@raahnuma/pipeline';
import { ADMISSIONS_PAGE_SIZE, buildAdmissionsPayload } from './admissions';

const NOW = new Date('2026-11-25T12:00:00.000Z');
const SOURCE_URL = 'https://admission.uet.edu.pk/program/1';
const trust: TrustFields = {
  source_url: SOURCE_URL,
  source_title: 'Official admissions fixture',
  last_verified: NOW.toISOString(),
  retrieved_on: NOW.toISOString(),
  verified_by: 'official-source-pipeline',
  status: 'VERIFIED',
  confidence: 'high',
  snapshot_ref: 'a'.repeat(64),
};

function source(overrides: Partial<SourceRegistryEntry> = {}): SourceRegistryEntry {
  return SourceRegistrySchema.parse({
    version: 1,
    updated_at: NOW.toISOString(),
    sources: [{
      id: 'uet-admissions',
      name: 'UET Admissions',
      url: SOURCE_URL,
      source_type: 'university_admissions',
      university_id: 'uet_lahore',
      enabled: true,
      schedule: 'daily',
      content_type: 'html',
      official: true,
      allowed_hosts: ['uet.edu.pk'],
      selectors: { content: 'main, body', program_links: 'a[href]' },
      patterns: {},
      robots_policy: { respect: true, user_agent: 'RaahnumaTestBot/1.0', request_delay_ms: 0 },
      fetch_state: { etag: null, last_modified: null, last_checked_at: NOW.toISOString(), content_hash: 'a'.repeat(64) },
      ...overrides,
    }],
  }).sources[0];
}

function run(overrides: Partial<SourceRun> = {}): SourceRun {
  return {
    id: 'run-1',
    source_id: 'uet-admissions',
    source_url: SOURCE_URL,
    started_at: '2026-11-25T11:00:00.000Z',
    finished_at: '2026-11-25T11:01:00.000Z',
    status: 'success',
    http_status: 200,
    content_hash: 'a'.repeat(64),
    record_counts: {},
    warnings: [],
    error: null,
    ...overrides,
  };
}

function offering(overrides: Partial<ProgramOffering> = {}): ProgramOffering {
  return {
    id: 'program-cs',
    university_id: 'nust',
    campus_id: null,
    degree_id: 'bs_computer_science',
    raw_program_name: 'BS Computer Science',
    shift: 'morning',
    admissions_status: 'open',
    recognition_status: 'unknown',
    recognition_note: 'University recognition is separate from program accreditation.',
    accreditation: null,
    official_program_url: SOURCE_URL,
    credit_hours: null,
    duration_years: null,
    last_seen_on_official_site: NOW.toISOString(),
    trust,
    ...overrides,
  };
}

function deadline(overrides: Partial<Deadline> = {}): Deadline {
  return {
    id: 'deadline-cs',
    program_id: 'program-cs',
    cycle_label: 'Fall 2026',
    type: 'application_close',
    date: '2026-11-29T19:00:00.000Z',
    timezone: 'Asia/Karachi',
    certainty: 'official',
    derived_from: null,
    range_end: null,
    trust,
    ...overrides,
  };
}

function merit(): MeritRecord {
  return {
    id: 'merit-cs',
    program_id: 'program-cs',
    cycle_label: 'Fall 2025',
    list_round: 'Merit List 1',
    seat_type: 'Open Merit',
    closing_aggregate: 82.5,
    scale_max: 100,
    formula_ref: null,
    source_url: SOURCE_URL,
    snapshot_ref: 'a'.repeat(64),
    trust,
  };
}

function curriculum(id: string, name: string): CurriculumDiscipline {
  return {
    id,
    name,
    revision_year: 2024,
    degree_levels: ['BS'],
    curriculum_url: 'https://www.hec.gov.pk/curriculum.pdf',
    draft: false,
    trust: { ...trust, source_url: 'https://www.hec.gov.pk/curriculum' },
  };
}

function fixtureCatalog(): PublishedCatalog {
  const universities: University[] = seedUniversities.map(university => ({
    ...university,
    hec_recognized: true,
    recognition_notes: 'Listed by HEC in the test fixture.',
    trust: { ...trust, source_url: 'https://www.hec.gov.pk/universities' },
  }));
  for (let index = 0; index < 27; index += 1) {
    universities.push({
      ...universities[0],
      id: `fixture_university_${index}`,
      name: `Fixture University ${String(index + 1).padStart(2, '0')}`,
      city: 'Lahore',
    });
  }
  return {
    universities,
    degrees: seedDegrees,
    programOfferings: [
      offering(),
      offering({
        id: 'program-se',
        university_id: 'fast_nu',
        degree_id: 'bs_software_engineering',
        raw_program_name: 'BS Software Engineering',
        admissions_status: 'closed',
      }),
    ],
    deadlines: [
      deadline(),
      deadline({
        id: 'deadline-se',
        program_id: 'program-se',
        date: '2027-01-24T19:00:00.000Z',
      }),
    ],
    meritRecords: [merit()],
    curriculumDisciplines: [curriculum('curr_computing', 'Computing'), curriculum('curr_arts', 'Fine Arts')],
    curriculumDetails: [],
    unmappedPrograms: [{
      id: 'unmapped-bba',
      raw_name: 'Bachelor of Business Administration',
      university_id: 'uet_lahore',
      campus_id: null,
      suggested_degree_id: null,
      status: 'pending',
      reviewed_by: null,
      trust: { ...trust, status: 'NEEDS_REVIEW', verified_by: null, confidence: 'low' },
    }],
    universitySources: { version: 1, updated_at: NOW.toISOString(), sources: [] },
    sourceRuns: [
      run({ id: 'old-run', started_at: '2026-11-24T11:00:00.000Z', finished_at: '2026-11-24T11:01:00.000Z', status: 'failed', error: 'Temporary failure' }),
      run(),
      run({ id: 'other-source', source_id: 'fast-admissions', source_url: 'https://www.nu.edu.pk/admissions/', status: 'failed', http_status: 403, error: 'HTTP 403' }),
    ],
  };
}

function registry() {
  return SourceRegistrySchema.parse({
    version: 1,
    updated_at: NOW.toISOString(),
    sources: [source(), source({
      id: 'fast-admissions',
      name: 'FAST Admissions',
      url: 'https://www.nu.edu.pk/admissions/',
      university_id: 'fast_nu',
      allowed_hosts: ['nu.edu.pk'],
    })],
  });
}

describe('admissions catalog view model', () => {
  it('paginates universities and exposes only aggregate review counts', () => {
    const payload = buildAdmissionsPayload(fixtureCatalog(), registry(), {}, NOW);

    expect(payload.universities).toHaveLength(ADMISSIONS_PAGE_SIZE);
    expect(payload.summary.universities).toBe(30);
    expect(payload.pagination).toMatchObject({ page: 1, total: 30, totalPages: 2 });
    expect(payload.summary.programs).toBe(2);
    expect(payload.summary.deadlines).toBe(2);
    expect(payload.summary.meritRecords).toBe(1);
    expect(payload.summary.unmappedPrograms).toBe(1);
    expect(payload).not.toHaveProperty('unmappedPrograms');
    expect(payload.sources[0].latestRun?.status).toBe('success');
    expect(payload.summary.healthySources).toBe(1);
  });

  it('filters programs by university, degree, status, and deadline window', () => {
    const catalog = fixtureCatalog();
    const sources = registry();

    expect(buildAdmissionsPayload(catalog, sources, { university: 'nust' }, NOW).programs.map(program => program.offering.id)).toEqual(['program-cs']);
    expect(buildAdmissionsPayload(catalog, sources, { degree: 'bs_software_engineering' }, NOW).programs.map(program => program.offering.id)).toEqual(['program-se']);
    expect(buildAdmissionsPayload(catalog, sources, { status: 'closed' }, NOW).programs.map(program => program.offering.id)).toEqual(['program-se']);
    expect(buildAdmissionsPayload(catalog, sources, { deadline: 'next_7_days' }, NOW).programs.map(program => program.offering.id)).toEqual(['program-cs']);
    expect(buildAdmissionsPayload(catalog, sources, { deadline: 'next_30_days' }, NOW).programs.map(program => program.offering.id)).toEqual(['program-cs']);
    expect(buildAdmissionsPayload(catalog, sources, { deadline: 'next_90_days' }, NOW).programs).toHaveLength(2);
  });

  it('keeps recognition search independent from program filters and narrows disciplines separately', () => {
    const catalog = fixtureCatalog();
    const sources = registry();
    const lahore = buildAdmissionsPayload(catalog, sources, { q: 'lahore' }, NOW);

    expect(lahore.summary.universities).toBeGreaterThan(0);
    expect(buildAdmissionsPayload(catalog, sources, { q: 'lahore', page: 2 }, NOW)
      .universities.some(university => university.id === 'uet_lahore')).toBe(true);
    const computing = buildAdmissionsPayload(catalog, sources, { discipline: 'curr_computing' }, NOW);
    expect(computing.curriculumDisciplines.map(discipline => discipline.id)).toEqual(['curr_computing']);
    expect(buildAdmissionsPayload(catalog, sources, { status: 'invalid', page: -2 }, NOW).query).toMatchObject({ status: 'all', page: 1 });
  });
});
