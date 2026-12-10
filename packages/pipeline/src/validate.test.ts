import { describe, expect, it } from 'vitest';
import { runDataQualityTests, validateAllData, validateEntity } from './validate';

const validData: Record<string, unknown[]> = {
  deadline: [{
    program_id: 'program-1',
    type: 'application_close',
    date: '2026-08-01T00:00:00.000Z',
    certainty: 'official',
    derived_from: null,
    range_end: null,
    trust: {
      source_url: null,
      source_title: null,
      last_verified: null,
      verified_by: null,
      status: 'UNVERIFIED',
      confidence: null,
    },
  }],
  feeStructure: [{ items: [{ amount: 1000, currency: 'PKR', per: 'semester' }] }],
  meritRecord: [{ scale_max: 100, closing_aggregate: 80, note: 'Aggregate 80' }],
  aggregateFormula: [{ components: [{ weight: 60 }, { weight: 40 }] }],
};

const invalidCases: Array<{ name: string; data: Record<string, unknown[]>; test: string }> = [
  {
    name: 'invalid deadline dates',
    data: { ...validData, deadline: [{ date: 'not-a-date' }] },
    test: 'Deadline dates valid ISO',
  },
  {
    name: 'non-positive fees',
    data: { ...validData, feeStructure: [{ items: [{ amount: 0, currency: 'PKR', per: 'semester' }] }] },
    test: 'Fee amounts positive',
  },
  {
    name: 'merit outside the declared scale',
    data: { ...validData, meritRecord: [{ scale_max: 100, closing_aggregate: 101 }] },
    test: 'Merit values in scale',
  },
  {
    name: 'personal identifiers in merit notes',
    data: { ...validData, meritRecord: [{ scale_max: 100, closing_aggregate: 80, note: '1234567' }] },
    test: 'No PII in merit records',
  },
  {
    name: 'formula weights that do not total 100',
    data: { ...validData, aggregateFormula: [{ components: [{ weight: 60 }, { weight: 20 }] }] },
    test: 'Aggregate formula weights sum to 100',
  },
  {
    name: 'expected dates without provenance',
    data: { ...validData, deadline: [{ date: '2026-08-01', certainty: 'expected', derived_from: null }] },
    test: 'Expected dates have derived_from',
  },
];

describe('admissions data validation', () => {
  it('passes schema and quality checks for valid sample records', () => {
    expect(validateEntity('deadline', validData.deadline[0]).valid).toBe(true);
    expect(runDataQualityTests(validData).passed).toBe(true);
  });

  it('reports schema errors with a useful field path', () => {
    const result = validateEntity('deadline', {});
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('rejects unknown entity collections instead of silently skipping them', () => {
    const result = validateAllData({ deadlines: validData.deadline });
    expect(result).toEqual({
      valid: false,
      errors: [{ entity: 'deadlines', field: '', message: 'Unknown entity type' }],
    });
  });

  it.each(invalidCases)('rejects $name', ({ data, test }) => {
    const result = runDataQualityTests(data);
    expect(result.passed).toBe(false);
    expect(result.results.find(item => item.test === test)?.passed).toBe(false);
  });
});
