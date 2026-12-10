import { assessmentQuestions } from '@raahnuma/content';

export const PROGRESS_KEY = 'assessment_progress';
export const RESULT_KEY = 'assessment_result';

export interface AssessmentProgress {
  mode: 'explore' | 'verify';
  verifyCareerId: string;
  answers: Record<string, string>;
  questionIndex: number;
}

export async function getAssessmentQuestions() {
  try {
    const seed = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : String(Date.now());
    const response = await fetch(`/api/assessment/questions?seed=${encodeURIComponent(seed)}`, {
      cache: 'no-store',
    });
    if (response.ok) {
      const data = (await response.json()) as { questions?: typeof assessmentQuestions };
      if (Array.isArray(data.questions) && data.questions.length === assessmentQuestions.length) {
        return data.questions;
      }
    }
  } catch {
    // Fall back cleanly to bundled verified questions
  }
  return assessmentQuestions;
}
