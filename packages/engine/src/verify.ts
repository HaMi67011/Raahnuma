// Verify mode scoring
import { VerifyStatement } from '@raahnuma/schema';

export interface VerifyAnswer {
  statementId: number;
  value: 0 | 33 | 67 | 100;
}

export interface VerifyAreaScore {
  area: string;
  score: number;
  answered: number;
  total: number;
}

export interface VerifyResult {
  careerId: string;
  overall: number;
  label: 'strong' | 'moderate' | 'weak';
  areas: VerifyAreaScore[];
  strengths: string[];
  gaps: string[];
  provisional: boolean;
  verdict: string;
}

export function scoreVerify(
  statements: VerifyStatement[],
  answers: VerifyAnswer[]
): VerifyResult {
  const answerMap = new Map(answers.map(a => [a.statementId, a.value]));
  
  const areaScores: Record<string, { sum: number; count: number }> = {};
  let totalSum = 0;
  let totalCount = 0;

  for (const stmt of statements) {
    const val = answerMap.get(stmt.n);
    if (val !== undefined) {
      if (!areaScores[stmt.dimension]) areaScores[stmt.dimension] = { sum: 0, count: 0 };
      areaScores[stmt.dimension].sum += val;
      areaScores[stmt.dimension].count += 1;
      totalSum += val;
      totalCount += 1;
    }
  }

  const areas: VerifyAreaScore[] = Object.entries(areaScores).map(([area, data]) => ({
    area,
    score: data.count > 0 ? Math.round(data.sum / data.count) : 0,
    answered: data.count,
    total: statements.filter(s => s.dimension === area).length,
  }));

  const overall = totalCount > 0 ? Math.round(totalSum / totalCount) : 0;
  const label = overall >= 75 ? 'strong' : overall >= 55 ? 'moderate' : 'weak';
  const provisional = totalCount < 6;

  const strengths = statements
    .filter(s => {
      const val = answerMap.get(s.n);
      return val !== undefined && val >= 67;
    })
    .map(s => s.good_text);

  const gaps = statements
    .filter(s => {
      const val = answerMap.get(s.n);
      return val !== undefined && val < 67;
    })
    .map(s => s.gap_text);

  const verdict = overall >= 75
    ? 'This career lines up well with your self-reported interests and traits.'
    : overall >= 55
    ? 'Reasonable fit with some gaps to work on.'
    : 'Doesn\'t match well right now. Try another career or take the full assessment for a stronger signal.';

  return {
    careerId: statements[0]?.career_id || '',
    overall,
    label,
    areas,
    strengths,
    gaps,
    provisional,
    verdict,
  };
}

export const VERIFY_SCALE = [
  { value: 0, label: 'Not me' },
  { value: 33, label: 'A little' },
  { value: 67, label: 'Mostly' },
  { value: 100, label: 'Very me' },
] as const;