import { describe, expect, it } from 'vitest';
import type { Career, CareerProfile, VerifyStatement } from '@raahnuma/schema';
import { runEngine, scoreVerify } from './index';

const trust = {
  source_url: null,
  source_title: null,
  last_verified: null,
  verified_by: null,
  status: 'UNVERIFIED' as const,
  confidence: null,
};

const career: Career = {
  id: 'test_career',
  slug: 'test-career',
  title: 'Test Career',
  summary: 'A deterministic scoring fixture.',
  daily_work: [],
  skills: [],
  myths: [],
  entry_level_roles: [],
  demand_notes: 'Sample content.',
  salary_range: null,
  related_fields: [],
  related_degrees: [],
  psco_code: null,
  isco_code: null,
  tier: 'A',
  student_facing: true,
  status: 'DRAFT',
  pathways: [],
  licensing_body: null,
  required_subjects: [],
  ai_drafted: false,
  reviewed_by: null,
  field_id: 'computing',
  trust,
};

const profile: CareerProfile = {
  career_id: career.id,
  interest_w: { R: 0, I: 1, A: 0, S: 0, E: 0, C: 0 },
  aptitude_w: { num: 0, log: 1, ver: 0, spa: 0 },
  trait_w: { focus: 0, persistence: 0, structure: 0, ambiguity: 0, collaboration: 0, communication: 0, pressure: 0, handson: 0 },
  value_tags: ['challenge'],
  tryout_families: ['software'],
  strength_text: {},
  gap_text: {},
  profile_version: 'test-1',
  reviewed_by: null,
  trust,
};

describe('assessment scoring', () => {
  it('renormalizes weights instead of treating missing sections as zero', () => {
    const result = runEngine([career], [profile], { 'INT-I1': '5' });
    expect(result.ranked).toHaveLength(1);
    expect(result.ranked[0].fit).toBe(100);
    expect(result.ranked[0].byComponent).toMatchObject({ interest: 100, aptitude: 0, tryout: null });
    expect(result.flags.insufficient_data).toBe(true);
  });

  it('scores an aptitude-only assessment without an interest penalty', () => {
    const result = runEngine([career], [profile], { 'APT-LOG1': 'correct' });
    expect(result.ranked[0].fit).toBe(100);
    expect(result.ranked[0].byComponent.aptitude).toBe(100);
    expect(result.flags.aptitude_at_chance).toEqual([]);
  });

  it.each([1, 2])('does not flag aptitude at chance after only %i attempted item(s)', (attempted) => {
    const answers = Object.fromEntries(
      Array.from({ length: attempted }, (_, index) => [`APT-LOG${index + 1}`, 'incorrect'])
    );
    const result = runEngine([career], [profile], answers);
    expect(result.flags.aptitude_at_chance).toEqual([]);
  });

  it('flags aptitude at chance after three attempted items', () => {
    const result = runEngine([career], [profile], {
      'APT-LOG1': 'incorrect',
      'APT-LOG2': 'incorrect',
      'APT-LOG3': 'incorrect',
    });
    expect(result.flags.aptitude_at_chance).toEqual(['log']);
  });

  it('only applies a try-out score when the career family was answered', () => {
    const unrelated = runEngine([career], [profile], { 'INT-I1': '5', 'TRY-data1': 'correct' });
    expect(unrelated.ranked[0].byComponent.tryout).toBeNull();

    const matching = runEngine([career], [profile], { 'INT-I1': '5', 'TRY-software1': 'correct' });
    expect(matching.ranked[0].byComponent.tryout).toBe(100);
  });

  it('returns no fabricated ranking for an empty assessment', () => {
    const result = runEngine([career], [profile], {});
    expect(result.ranked).toEqual([]);
    expect(result.top3).toEqual([]);
    expect(result.flags.insufficient_data).toBe(true);
  });
});

describe('verify scoring', () => {
  const statements: VerifyStatement[] = Array.from({ length: 6 }, (_, index) => ({
    career_id: career.id,
    n: index + 1,
    dimension: 'Interest',
    text_en: `Statement ${index + 1}`,
    text_ur: null,
    good_text: 'Fits',
    gap_text: 'Needs work',
    trust,
  }));

  it('marks a complete self-report as non-provisional', () => {
    const result = scoreVerify(statements, statements.map(statement => ({ statementId: statement.n, value: 100 })));
    expect(result).toMatchObject({ overall: 100, label: 'strong', provisional: false });
  });

  it('keeps partial self-reports provisional', () => {
    const result = scoreVerify(statements, [{ statementId: 1, value: 100 }]);
    expect(result.overall).toBe(100);
    expect(result.provisional).toBe(true);
  });
});
