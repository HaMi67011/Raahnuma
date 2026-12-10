import { describe, expect, it } from 'vitest';
import type { CurriculumDetail, ProgramOffering } from '@raahnuma/schema';
import { seedDegrees, seedUniversities } from '@raahnuma/content';
import type { PublishedCatalog } from '@raahnuma/pipeline';
import { buildDegreeCatalogPayload, buildDegreeDetailsPayload } from './degree-catalog';

const now = '2026-11-25T12:00:00.000Z';
const trust = {
  source_url: 'https://www.hec.gov.pk/curriculum-list',
  source_title: 'HEC Revised Curriculum',
  last_verified: now,
  retrieved_on: now,
  verified_by: 'official-source-pipeline',
  status: 'VERIFIED' as const,
  confidence: 'high' as const,
  snapshot_ref: 'a'.repeat(64),
};

const detail: CurriculumDetail = {
  id: 'detail_curr_international_relations',
  discipline_id: 'curr_international_relations',
  degree_level: 'BS',
  duration_years: 4,
  semester_count: 8,
  course_count: 42,
  total_credit_hours: 130,
  academic_system: 'semester',
  semesters: [{
    number: 1,
    label: 'Semester 1',
    total_credit_hours: 18,
    courses: [{ code: 'IR-101', title: 'Introduction to International Relations', credit_hours: 3, course_type: 'Core' }],
  }],
  extraction_status: 'extracted',
  counting_method: 'Course count uses the explicit total stated by HEC.',
  draft: false,
  trust: {
    ...trust,
    source_url: 'https://www.hec.gov.pk/international-relations.pdf',
    source_title: 'International Relations official HEC curriculum document',
  },
};

function offering(overrides: Partial<ProgramOffering> = {}): ProgramOffering {
  return {
    id: 'program_international_relations',
    university_id: 'nust',
    campus_id: null,
    degree_id: null,
    discipline_id: 'curr_international_relations',
    raw_program_name: 'BS International Relations',
    shift: null,
    admissions_status: 'unknown',
    recognition_status: 'unknown',
    recognition_note: null,
    accreditation: null,
    official_program_url: 'https://nust.edu.pk/program/international-relations',
    credit_hours: 130,
    duration_years: 4,
    semester_count: 8,
    course_count: 2,
    courses: [
      { semester_number: 1, code: 'IR-101', title: 'Introduction to International Relations', credit_hours: 3, course_type: 'Core' },
      { semester_number: 2, code: 'IR-102', title: 'Research Methods', credit_hours: 3, course_type: 'Core' },
    ],
    course_details_source_url: 'https://nust.edu.pk/program/international-relations',
    course_details_last_verified: now,
    fees: [{
      label: 'Tuition Fee',
      amount: 4_000,
      currency: 'PKR',
      frequency: 'per_semester',
      source_url: 'https://nust.edu.pk/fees',
      last_verified: now,
    }],
    academic_system: 'semester',
    exam_components: ['Assessment includes mid-term examination.'],
    exam_pattern_source_url: 'https://nust.edu.pk/exam-policy',
    exam_pattern_last_verified: now,
    last_seen_on_official_site: now,
    trust: {
      ...trust,
      source_url: 'https://nust.edu.pk/program/international-relations',
      source_title: 'Official NUST program page',
    },
    ...overrides,
  };
}

const catalog: PublishedCatalog = {
  universities: seedUniversities,
  degrees: seedDegrees,
  curriculumDisciplines: [{
    id: 'curr_international_relations',
    name: 'International Relations',
    canonical_key: 'international_relations',
    aliases: ['International Relation', 'International Relations', 'Curriculum of International Relations'],
    revision_year: 2025,
    degree_levels: ['BS', 'MS'],
    curriculum_url: 'https://www.hec.gov.pk/international-relations.pdf',
    draft: false,
    trust,
  }],
  curriculumDetails: [detail],
  programOfferings: [
    offering(),
    offering({
      id: 'program_legacy_alias',
      discipline_id: undefined,
      raw_program_name: 'BS International Relation',
      university_id: 'uet_lahore',
    }),
    offering({
      id: 'program_unverified',
      university_id: 'fast_nu',
      trust: { ...trust, status: 'NEEDS_REVIEW', verified_by: null },
    }),
    offering({ id: 'program_unknown_university', university_id: 'missing_university' }),
  ],
  deadlines: [],
  meritRecords: [],
  sourceRuns: [],
  unmappedPrograms: [],
  universitySources: { version: 1, updated_at: now, sources: [] },
};

describe('degree detail data access', () => {
  it('finds canonical records through historical aliases and reports verified details', () => {
    const payload = buildDegreeCatalogPayload(catalog, { q: 'International Relation' });

    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0]).toMatchObject({
      id: 'curr_international_relations',
      name: 'International Relations',
      detail_status: 'extracted',
      has_verified_details: true,
    });
  });

  it('joins verified direct mappings and exact legacy aliases without unverified offerings', () => {
    const payload = buildDegreeDetailsPayload(catalog, 'curr_international_relations', new Date(now));

    expect(payload?.details).toEqual([detail]);
    expect(payload?.offerings.map(item => item.offering.id)).toEqual([
      'program_international_relations',
      'program_legacy_alias',
    ]);
    expect(payload?.coverage).toEqual({ verifiedUniversities: 2, verifiedPrograms: 2 });
    expect(payload?.offerings[0].offering).toMatchObject({
      semester_count: 8,
      course_count: 2,
      credit_hours: 130,
      courses: [{ code: 'IR-101' }, { code: 'IR-102' }],
      fees: [{ label: 'Tuition Fee', amount: 4_000, frequency: 'per_semester' }],
    });
  });

  it('returns null for unknown canonical IDs', () => {
    expect(buildDegreeDetailsPayload(catalog, 'curr_missing')).toBeNull();
  });
});
