import { describe, expect, it } from 'vitest';
import { assessmentQuestions } from './questions';
import { assessmentAnswerKey } from './answer-key';
import * as publicContent from './index';

describe('assessment content', () => {
  it('contains the 48 questions required by the scoring engine', () => {
    expect(assessmentQuestions).toHaveLength(48);
    expect(assessmentQuestions.filter(question => question.id.startsWith('INT-'))).toHaveLength(18);
    expect(assessmentQuestions.filter(question => question.id.startsWith('APT-'))).toHaveLength(12);
    expect(assessmentQuestions.filter(question => question.id.startsWith('WS-'))).toHaveLength(8);
    expect(assessmentQuestions.filter(question => question.id.startsWith('VAL-'))).toHaveLength(6);
    expect(assessmentQuestions.filter(question => question.id.startsWith('TRY-'))).toHaveLength(4);
  });

  it('uses unique IDs and valid option counts', () => {
    expect(new Set(assessmentQuestions.map(question => question.id)).size).toBe(48);
    for (const question of assessmentQuestions) {
      expect(question.options.length).toBeGreaterThanOrEqual(2);
      expect(question.prompt.trim()).not.toBe('');
      expect(question).not.toHaveProperty('correctIndex');
    }
  });

  it('keeps every objective answer key aligned with a public question', () => {
    const objectiveIds = assessmentQuestions
      .filter(question => question.id.startsWith('APT-') || question.id.startsWith('TRY-'))
      .map(question => question.id)
      .sort();
    expect(Object.keys(assessmentAnswerKey).sort()).toEqual(objectiveIds);

    for (const question of assessmentQuestions) {
      const correctIndex = assessmentAnswerKey[question.id];
      if (correctIndex !== undefined) {
        expect(Number.isInteger(correctIndex)).toBe(true);
        expect(correctIndex).toBeGreaterThanOrEqual(0);
        expect(correctIndex).toBeLessThan(question.options.length);
      }
    }
  });

  it('does not expose the objective answer key through the public package entry', () => {
    expect('assessmentAnswerKey' in publicContent).toBe(false);
  });

  it('marks bundled careers as unverified', () => {
    expect(publicContent.seedCareers.every(career => career.trust.status === 'UNVERIFIED')).toBe(true);
  });
});
