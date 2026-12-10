import { z } from "zod";
import { makeEntitySchema } from "../trust/trust-fields";

export const AssessmentItemSchema = makeEntitySchema({
  id: z.string(),
  dimension: z.enum(["interests", "aptitude", "workstyle", "values", "tryout", "free_text", "practical"]),
  subscale: z.string(),
  type: z.enum(["likert5", "likert4", "mcq", "pair", "text"]),
  text_en: z.string(),
  text_ur: z.string().nullable(),
  options: z.array(z.string()).optional(),
  answer_key: z.string().nullable(),
  reverse: z.boolean().default(false),
  family: z.string().nullable(),
  item_version: z.string(),
});

export const VerifyStatementSchema = makeEntitySchema({
  career_id: z.string(),
  n: z.number().int().min(1).max(6),
  dimension: z.enum(["Interest", "Skills", "Work style", "Mindset"]),
  text_en: z.string(),
  text_ur: z.string().nullable(),
  good_text: z.string(),
  gap_text: z.string(),
});

export const TryOutTaskSchema = makeEntitySchema({
  id: z.string(),
  family: z.string(),
  prompt: z.string(),
  code: z.string().nullable(),
  options: z.array(z.string()),
  answer_key: z.string(),
});

export const FreeTextPromptSchema = makeEntitySchema({
  id: z.string(),
  prompt_en: z.string(),
  prompt_ur: z.string().nullable(),
  max_chars: z.number().default(500),
});

export const PracticalQuestionSchema = makeEntitySchema({
  id: z.string(),
  question_en: z.string(),
  question_ur: z.string().nullable(),
  options: z.array(z.string()),
});

export type AssessmentItem = z.infer<typeof AssessmentItemSchema>;
export type VerifyStatement = z.infer<typeof VerifyStatementSchema>;
export type TryOutTask = z.infer<typeof TryOutTaskSchema>;
export type FreeTextPrompt = z.infer<typeof FreeTextPromptSchema>;
export type PracticalQuestion = z.infer<typeof PracticalQuestionSchema>;
