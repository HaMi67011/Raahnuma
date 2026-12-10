import { z } from "zod";

export const EngineOutputSchema = z.object({
  engine_version: z.string(),
  ranked: z.array(z.object({
    career_id: z.string(),
    fit: z.number(),
    label: z.enum(["strong", "moderate", "weak"]),
    by_component: z.object({
      interest: z.number(),
      aptitude: z.number(),
      workstyle: z.number(),
      values: z.number(),
      tryout: z.number().nullable(),
    }),
    by_dimension: z.record(z.string(), z.number()),
    strengths: z.array(z.string()),
    gaps: z.array(z.string()),
    next_steps: z.array(z.string()),
    eligibility: z.enum(["direct", "bridge_needed", "check_official_rules"]),
  })),
  top3: z.array(z.string()),
  shortlist: z.array(z.string()),
  flags: z.object({
    insufficient_data: z.boolean(),
    straight_lining: z.boolean(),
    aptitude_at_chance: z.array(z.string()),
  }),
  disclaimers: z.array(z.string()),
});

export type EngineOutput = z.infer<typeof EngineOutputSchema>;