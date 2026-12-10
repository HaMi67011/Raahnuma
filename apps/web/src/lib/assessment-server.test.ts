import { describe, expect, it } from 'vitest';
import { gradeAnswers, serializeEngineOutput, submitAssessment } from './assessment-server';
import { parseStoredResult } from './results';

describe('server-side assessment grading', () => {
  it('converts numeric objective answers without trusting client grades', () => {
    expect(gradeAnswers({
      'INT-I1': '5',
      'APT-NUM1': '2',
      'APT-LOG1': '1',
      'TRY-data1': '4',
    })).toEqual({
      'INT-I1': '5',
      'APT-NUM1': 'correct',
      'APT-LOG1': 'correct',
      'TRY-data1': 'correct',
    });
  });

  it('rejects an unknown verify career', async () => {
    await expect(submitAssessment({ mode: 'verify', verifyCareerId: 'missing', answers: {} }))
      .rejects.toThrow('UNKNOWN_CAREER');
  });

  it('serializes and restores a stored result', async () => {
    const { engineResult } = await submitAssessment({ mode: 'explore', answers: { 'INT-I1': '5' } });
    const raw = JSON.stringify({
      sessionId: 'test-session',
      mode: 'explore',
      engineResult: serializeEngineOutput(engineResult),
    });
    const parsed = await parseStoredResult(raw);
    expect(parsed?.sessionId).toBe('test-session');
    expect(parsed?.engineResult.ranked.length).toBeGreaterThan(0);
    expect(await parseStoredResult('{invalid')).toBeNull();
  });
});
