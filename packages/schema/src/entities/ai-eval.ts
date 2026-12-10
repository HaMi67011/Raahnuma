import { z } from "zod";

export const AIShortlistItemSchema = z.object({
  career_id: z.string(),
  name: z.string(),
  engine_rank: z.number().int(),
  engine_fit: z.number(),
  components: z.object({
    interest: z.number(),
    aptitude: z.number(),
    workstyle: z.number(),
    values: z.number(),
    tryout: z.number().nullable(),
  }),
  catalog_note: z.string(),
});

export const AIAnswerSchema = z.object({
  question_id: z.string(),
  question: z.string(),
  answer: z.string(),
});

export const AIScoresSchema = z.object({
  interest: z.object({
    R: z.number(), I: z.number(), A: z.number(), S: z.number(), E: z.number(), C: z.number(),
  }),
  aptitude: z.object({
    num: z.number(), log: z.number(), ver: z.number(), spa: z.number(),
  }),
  traits: z.object({
    focus: z.number(), persistence: z.number(), structure: z.number(), ambiguity: z.number(),
    collaboration: z.number(), communication: z.number(), pressure: z.number(), handson: z.number(),
  }),
  value_axes: z.array(z.string()),
  tryout: z.object({
    software: z.number(), data: z.number(), hardware: z.number(),
  }),
});

export const AIFreeTextSchema = z.object({
  id: z.string(),
  text: z.string(),
});

export const AIEvalInputSchema = z.object({
  shortlist: z.array(AIShortlistItemSchema),
  answers: z.array(AIAnswerSchema),
  scores: AIScoresSchema,
  free_text: z.array(AIFreeTextSchema),
});

export type AIEvalInput = z.infer<typeof AIEvalInputSchema>;

export const AIEvidenceSchema = z.object({
  question_id: z.string(),
  note: z.string(),
});

export const AITop3ItemSchema = z.object({
  rank: z.number().int().min(1).max(3),
  career_id: z.string(),
  why: z.array(z.string()).min(2).max(4),
  evidence: z.array(AIEvidenceSchema),
  gaps: z.array(z.string()),
  next_steps: z.array(z.string()),
  confidence: z.enum(["high", "medium", "low"]),
  deviation_note: z.string().nullable(),
});

export const AIEvalOutputSchema = z.object({
  top3: z.array(AITop3ItemSchema).length(3),
  not_a_fit_note: z.string().nullable(),
  insufficient_data: z.boolean(),
});

export type AIEvalOutput = z.infer<typeof AIEvalOutputSchema>;

export const AIEvalOutputValidator = AIEvalOutputSchema.refine(
  (data) => {
    const careerIds = data.top3.map((item) => item.career_id);
    return new Set(careerIds).size === 3;
  },
  { message: "Duplicate career_ids in top3", path: ["top3"] }
);

export const ProviderResultSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    json: z.unknown(),
    usage: z.object({
      inputTokens: z.number(),
      outputTokens: z.number(),
    }),
    rate: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    ok: z.literal(false),
    kind: z.enum(["rate_limited", "timeout", "server", "bad_request", "blocked"]),
    retryAfterSec: z.number().optional(),
  }),
]);

export type ProviderResult = z.infer<typeof ProviderResultSchema>;