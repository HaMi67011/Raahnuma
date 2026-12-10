import type { EngineOutput } from '@raahnuma/engine';
import { runEngine } from '@raahnuma/engine';
import { loadContent } from '@raahnuma/content';
import { assessmentAnswerKey } from '@raahnuma/content/answer-key';

export interface SubmitAssessmentInput {
  mode: 'explore' | 'verify';
  verifyCareerId?: string;
  answers: Record<string, string>;
}

export function gradeAnswers(answers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(answers).map(([id, answer]) => {
    const correctIndex = assessmentAnswerKey[id];
    if (correctIndex === undefined) return [id, answer];
    return [id, Number(answer) - 1 === correctIndex ? 'correct' : 'incorrect'];
  }));
}

export async function submitAssessment(input: SubmitAssessmentInput): Promise<{
  engineResult: EngineOutput;
  aiStatus: 'skipped';
}> {
  const content = await loadContent();
  const careers = input.mode === 'verify' && input.verifyCareerId
    ? content.careers.filter(career => career.id === input.verifyCareerId)
    : content.careers;

  if (careers.length === 0) throw new Error('UNKNOWN_CAREER');

  const result = runEngine(careers, content.careerProfiles, gradeAnswers(input.answers));
  return { engineResult: result, aiStatus: 'skipped' };
}

export function serializeEngineOutput(result: EngineOutput) {
  return {
    engine_version: result.engine_version,
    ranked: result.ranked.map(item => ({
      career_id: item.career.id,
      fit: item.fit,
      label: item.label,
      by_component: item.byComponent,
      by_dimension: item.byDimension,
      strengths: item.strengths,
      gaps: item.gaps,
      next_steps: item.nextSteps,
      eligibility: item.eligibility,
    })),
    careers: Object.fromEntries(result.ranked.map(item => [item.career.id, item.career])),
    top3: result.top3,
    shortlist: result.shortlist,
    flags: result.flags,
    disclaimers: result.disclaimers,
  };
}
