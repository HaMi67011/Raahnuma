import { z } from "zod";

export const ProfileSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  device_id: z.string().nullable(),
  locale: z.string().default("en"),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const AssessmentSessionSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  device_id: z.string().nullable(),
  mode: z.enum(["explore", "verify"]),
  verify_career_id: z.string().nullable(),
  status: z.enum(["in_progress", "submitted", "completed", "failed"]),
  engine_version: z.string().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  completed_at: z.string().datetime().nullable(),
});

export const AnswersSchema = z.object({
  session_id: z.string().uuid(),
  answers: z.record(z.string(), z.unknown()),
  submitted_at: z.string().datetime(),
});

export const EngineResultSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().uuid(),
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
  created_at: z.string().datetime(),
});

export const AIEvaluationSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().uuid(),
  provider: z.enum(["gemini", "groq"]),
  model_id: z.string(),
  prompt_version: z.string(),
  input_hash: z.string(),
  output: z.unknown(),
  validation_status: z.enum(["valid", "invalid", "retry", "failed"]),
  deviation_events: z.array(z.unknown()).nullable(),
  token_counts: z.object({
    input: z.number(),
    output: z.number(),
  }),
  latency_ms: z.number(),
  created_at: z.string().datetime(),
});

export const AIUsageSchema = z.object({
  id: z.string().uuid(),
  scope: z.enum(["user", "ip", "global"]),
  scope_key: z.string(),
  window_start: z.string().datetime(),
  count: z.number().int(),
  provider: z.enum(["gemini", "groq"]).nullable(),
});

export const AIJobSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().uuid(),
  provider: z.enum(["gemini", "groq"]).nullable(),
  priority: z.number().int().default(0),
  status: z.enum(["pending", "processing", "completed", "failed"]),
  attempts: z.number().int().default(0),
  scheduled_for: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const ErrorReportSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  device_id: z.string().nullable(),
  entity_type: z.string(),
  entity_id: z.string(),
  field: z.string().nullable(),
  message: z.string(),
  status: z.enum(["open", "triaged", "fixed", "wontfix"]),
  created_at: z.string().datetime(),
  resolved_at: z.string().datetime().nullable(),
});

export const AuditLogSchema = z.object({
  id: z.string().uuid(),
  actor: z.string(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string(),
  changes: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string().datetime(),
});

export const HeartbeatSchema = z.object({
  id: z.string().uuid(),
  service: z.string(),
  status: z.enum(["healthy", "degraded", "down"]),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string().datetime(),
});

export type Profile = z.infer<typeof ProfileSchema>;
export type AssessmentSession = z.infer<typeof AssessmentSessionSchema>;
export type Answers = z.infer<typeof AnswersSchema>;
export type EngineResult = z.infer<typeof EngineResultSchema>;
export type AIEvaluation = z.infer<typeof AIEvaluationSchema>;
export type AIUsage = z.infer<typeof AIUsageSchema>;
export type AIJob = z.infer<typeof AIJobSchema>;
export type ErrorReport = z.infer<typeof ErrorReportSchema>;
export type AuditLog = z.infer<typeof AuditLogSchema>;
export type Heartbeat = z.infer<typeof HeartbeatSchema>;