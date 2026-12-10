// Validator - server-side Zod validation for AI outputs
import { AIEvalOutput, AIEvalInput } from '@raahnuma/schema';
import { z } from 'zod';

export const AIEvalOutputSchema = z.object({
  top3: z.array(z.object({
    rank: z.number().int().min(1).max(3),
    career_id: z.string(),
    why: z.array(z.string()).min(2).max(4),
    evidence: z.array(z.object({
      question_id: z.string(),
      note: z.string(),
    })),
    gaps: z.array(z.string()),
    next_steps: z.array(z.string()),
    confidence: z.enum(['high', 'medium', 'low']),
    deviation_note: z.string().nullable(),
  })).length(3),
  not_a_fit_note: z.string().nullable(),
  insufficient_data: z.boolean(),
}).refine(data => {
  const ids = data.top3.map(t => t.career_id);
  return new Set(ids).size === 3;
}, { message: 'Duplicate career_ids', path: ['top3'] });

export function validateAIEvalOutput(output: unknown, input: AIEvalInput): AIEvalOutput | null {
  const parsed = AIEvalOutputSchema.safeParse(output);
  if (!parsed.success) return null;

  const result = parsed.data;

  // Check all career_ids are in shortlist
  const shortlistIds = new Set(input.shortlist.map(s => s.career_id));
  for (const item of result.top3) {
    if (!shortlistIds.has(item.career_id)) return null;
  }

  // Check evidence question_ids exist in answers
  const answerIds = new Set(input.answers.map(a => a.question_id));
  for (const item of result.top3) {
    for (const ev of item.evidence) {
      if (!answerIds.has(ev.question_id)) return null;
    }
  }

  // Check why length
  for (const item of result.top3) {
    if (item.why.length < 2 || item.why.length > 4) return null;
    // Check at least one question_id cited
    const hasCitation = item.why.some(w => 
      input.answers.some(a => w.includes(a.question_id))
    );
    if (!hasCitation) return null;
  }

  // Check no currency/dates in text fields
  const textFields = [
    ...result.top3.flatMap(t => [...t.why, ...t.gaps, ...t.next_steps]),
    result.not_a_fit_note || '',
  ];
  
  const currencyRegex = /(Rs|PKR|\$)\s*\d/;
  const dateRegex = /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/;
  
  for (const text of textFields) {
    if (currencyRegex.test(text) || dateRegex.test(text)) return null;
  }

  // Deviation check
  for (const item of result.top3) {
    const engineRank = input.shortlist.findIndex(s => s.career_id === item.career_id) + 1;
    if (engineRank > 0 && engineRank > 3 && item.rank === 1) {
      if (!item.deviation_note) return null;
    }
    if (engineRank > 5) return null;
  }

  return result;
}