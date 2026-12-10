import { z } from "zod";

export const TrustFieldsSchema = z.object({
  source_url: z.string().url().nullable(),
  source_title: z.string().nullable(),
  last_verified: z.string().datetime().nullable(),
  verified_by: z.string().nullable(),
  status: z.enum(["VERIFIED", "UNVERIFIED", "STALE", "NEEDS_REVIEW"]),
  confidence: z.enum(["high", "medium", "low"]).nullable(),
  notes: z.string().optional(),
  retrieved_on: z.string().datetime().optional(),
  snapshot_ref: z.string().optional(),
});

export type TrustFields = z.infer<typeof TrustFieldsSchema>;

export const makeEntitySchema = <T extends z.ZodRawShape>(shape: T) => {
  return z.object({
    ...shape,
    trust: TrustFieldsSchema,
  });
};