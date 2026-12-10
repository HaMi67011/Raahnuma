import { describe, expect, it } from 'vitest';
import { CareerSchema } from './catalog';
import { TrustFieldsSchema } from '../trust/trust-fields';

const trust = {
  source_url: null,
  source_title: null,
  last_verified: null,
  verified_by: null,
  status: 'UNVERIFIED' as const,
  confidence: null,
};

const career = {
  id: 'software_engineer',
  slug: 'software-engineer',
  title: 'Software Engineer',
  summary: 'Builds software systems.',
  daily_work: ['Write code'],
  skills: ['Programming'],
  myths: [],
  entry_level_roles: ['Junior Developer'],
  demand_notes: 'Sample content.',
  salary_range: null,
  related_fields: ['computing'],
  related_degrees: ['bs_computer_science'],
  psco_code: null,
  isco_code: null,
  tier: 'A',
  student_facing: true,
  status: 'DRAFT',
  pathways: [{ type: 'degree', description: 'Study computer science.' }],
  licensing_body: null,
  required_subjects: ['Mathematics'],
  ai_drafted: false,
  reviewed_by: null,
  field_id: 'computing',
  trust,
};

describe('catalog schemas', () => {
  it('accepts a complete career with explicit unverified trust fields', () => {
    expect(CareerSchema.safeParse(career).success).toBe(true);
  });

  it('rejects missing trust metadata', () => {
    const { trust: _trust, ...withoutTrust } = career;
    expect(CareerSchema.safeParse(withoutTrust).success).toBe(false);
  });

  it('rejects unknown trust statuses', () => {
    expect(TrustFieldsSchema.safeParse({ ...trust, status: 'UNKNOWN' }).success).toBe(false);
  });
});
