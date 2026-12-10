import { z } from "zod";
import { makeEntitySchema } from "../trust/trust-fields";

export const AdmissionCycleSchema = makeEntitySchema({
  program_id: z.string(),
  cycle_label: z.string(),
  intake: z.enum(["fall", "spring", "other"]),
  status: z.enum(["announced", "expected", "closed"]),
  seats: z.number().nullable(),
  notes: z.string().nullable(),
});

export const EligibilityRuleKindSchema = z.enum([
  "min_marks",
  "accepted_group",
  "required_subject",
  "age_limit",
  "domicile_or_quota",
  "test_required",
  "other",
]);

export const EligibilityRuleParamsSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("min_marks"), exam: z.string(), min_percent: z.number() }),
  z.object({ kind: z.literal("accepted_group"), groups: z.array(z.string()) }),
  z.object({ kind: z.literal("required_subject"), subjects: z.array(z.string()) }),
  z.object({ kind: z.literal("age_limit"), max_age: z.number() }),
  z.object({ kind: z.literal("domicile_or_quota"), details: z.string() }),
  z.object({ kind: z.literal("test_required"), test_id: z.string(), weight: z.number() }),
  z.object({ kind: z.literal("other"), description: z.string() }),
]);

export const EligibilityRuleSchema = makeEntitySchema({
  id: z.string(),
  kind: EligibilityRuleKindSchema,
  params: EligibilityRuleParamsSchema,
  text_en: z.string(),
  applies_to: z.enum(["all", "o_a_levels", "foreign_qualification", "reserved_seats"]),
});

export const DocumentRequirementSchema = makeEntitySchema({
  name: z.string(),
  copies: z.number().nullable(),
  attested: z.boolean().nullable(),
  applies_to: z.enum(["all", "o_a_levels", "foreign_qualification", "reserved_seats"]),
  notes: z.string().nullable(),
});

export const ApplicationProcessSchema = makeEntitySchema({
  steps: z.array(z.string()),
  portal_url: z.string().url().nullable(),
  application_fee: z.object({
    amount: z.number(),
    currency: z.string().default("PKR"),
    refundable: z.boolean().nullable(),
  }).nullable(),
  photo_or_format_notes: z.string().nullable(),
  payment_method_notes: z.string().nullable(),
});

export const AggregateFormulaComponentSchema = z.object({
  name: z.string(),
  source: z.enum(["matric", "inter", "test", "interview", "other"]),
  weight: z.number(),
  max_marks: z.number().nullable(),
  notes: z.string().nullable(),
});

export const AggregateFormulaSchema = makeEntitySchema({
  components: z.array(AggregateFormulaComponentSchema),
  rounding: z.enum(["nearest", "down", "up", "none"]),
  adjustments: z.array(z.object({
    description: z.string(),
    value: z.number(),
    condition: z.string(),
  })),
  source_url: z.string().url().nullable(),
});

export const FeeItemSchema = z.object({
  type: z.enum(["tuition", "admission", "registration", "security_deposit", "exam", "library", "lab", "hostel", "transport", "other"]),
  amount: z.number(),
  currency: z.string().default("PKR"),
  per: z.enum(["semester", "year", "credit_hour", "one_time"]),
  refundable: z.boolean().nullable(),
  note: z.string().nullable(),
});

export const FeeStructureSchema = makeEntitySchema({
  program_id: z.string(),
  academic_year: z.string(),
  seat_type: z.string(),
  items: z.array(FeeItemSchema),
  estimate_assumptions: z.object({
    semesters: z.number(),
    credit_hours: z.number(),
  }),
  effective_from: z.string().datetime().nullable(),
});

export const ScholarshipCoverageSchema = z.object({
  type: z.enum(["percent_tuition", "fixed_amount", "full_with_stipend", "other"]),
  value: z.number().nullable(),
  note: z.string().nullable(),
});

export const ScholarshipSchema = makeEntitySchema({
  id: z.string(),
  name: z.string(),
  provider_type: z.enum(["university", "hec_or_government", "private", "ngo", "international"]),
  provider: z.string(),
  kind: z.enum(["merit", "need_based", "sports", "special_category", "other"]),
  coverage: ScholarshipCoverageSchema,
  eligibility: z.array(EligibilityRuleSchema),
  documents: z.array(DocumentRequirementSchema),
  deadline: z.string().datetime().nullable(),
  apply_url: z.string().url().nullable(),
  renewal_conditions: z.string().nullable(),
  applies_to: z.object({
    universities: z.array(z.string()),
    programs: z.array(z.string()),
  }),
  cycle: z.string().nullable(),
});

export const MeritRecordSchema = makeEntitySchema({
  id: z.string().optional(),
  program_id: z.string(),
  cycle_label: z.string(),
  list_round: z.string(),
  seat_type: z.string(),
  closing_aggregate: z.number(),
  scale_max: z.number().default(100),
  formula_ref: z.string().nullable(),
  source_url: z.string().url().nullable(),
  snapshot_ref: z.string().nullable(),
});

export const EntryTestCycleSchema = makeEntitySchema({
  test_id: z.string(),
  cycle_label: z.string(),
  registration_open: z.string().datetime().nullable(),
  registration_close: z.string().datetime().nullable(),
  test_dates: z.array(z.string().datetime()),
  result_date: z.string().datetime().nullable(),
  test_fee: z.object({
    amount: z.number(),
    currency: z.string().default("PKR"),
  }).nullable(),
  syllabus_url: z.string().url().nullable(),
  past_papers_url: z.string().url().nullable(),
  score_validity_years: z.number().nullable(),
});

export const DeadlineTypeSchema = z.enum([
  "application_open",
  "application_close",
  "test_registration_close",
  "test_date",
  "result_announce",
  "merit_list",
  "fee_submission",
  "classes_start",
  "scholarship_deadline",
  "other",
]);

export const DeadlineCertaintySchema = z.enum(["official", "expected", "unknown"]);

export const DeadlineSchema = makeEntitySchema({
  id: z.string().optional(),
  program_id: z.string(),
  cycle_label: z.string().optional(),
  type: DeadlineTypeSchema,
  date: z.string().datetime(),
  timezone: z.string().default("Asia/Karachi"),
  certainty: DeadlineCertaintySchema,
  derived_from: z.string().nullable(),
  range_end: z.string().datetime().nullable(),
});

export type AdmissionCycle = z.infer<typeof AdmissionCycleSchema>;
export type EligibilityRule = z.infer<typeof EligibilityRuleSchema>;
export type DocumentRequirement = z.infer<typeof DocumentRequirementSchema>;
export type ApplicationProcess = z.infer<typeof ApplicationProcessSchema>;
export type AggregateFormula = z.infer<typeof AggregateFormulaSchema>;
export type FeeStructure = z.infer<typeof FeeStructureSchema>;
export type Scholarship = z.infer<typeof ScholarshipSchema>;
export type MeritRecord = z.infer<typeof MeritRecordSchema>;
export type EntryTestCycle = z.infer<typeof EntryTestCycleSchema>;
export type Deadline = z.infer<typeof DeadlineSchema>;