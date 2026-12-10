import { z } from "zod";
import { makeEntitySchema } from "../trust/trust-fields";

export const FieldSchema = makeEntitySchema({
  id: z.string(),
  name_en: z.string(),
  name_ur: z.string().nullable(),
  parent_id: z.string().nullable(),
  area: z.string(),
  field: z.string(),
  sub_field: z.string().nullable(),
  emerging: z.boolean().default(false),
  isced_code: z.string().nullable(),
});

export const CareerSchema = makeEntitySchema({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  daily_work: z.array(z.string()),
  skills: z.array(z.string()),
  myths: z.array(z.string()),
  entry_level_roles: z.array(z.string()),
  demand_notes: z.string(),
  salary_range: z.object({
    min: z.number().nullable(),
    max: z.number().nullable(),
    currency: z.string().default("PKR"),
    year: z.number(),
    source_url: z.string().url().nullable(),
  }).nullable(),
  related_fields: z.array(z.string()),
  related_degrees: z.array(z.string()),
  psco_code: z.string().nullable(),
  isco_code: z.string().nullable(),
  tier: z.enum(["A", "B", "C"]),
  student_facing: z.boolean().default(true),
  status: z.enum(["DRAFT", "REVIEWED", "PUBLISHED"]),
  pathways: z.array(z.object({
    type: z.enum(["degree", "diploma", "exam", "apprenticeship"]),
    description: z.string(),
  })),
  licensing_body: z.string().nullable(),
  required_subjects: z.array(z.string()),
  ai_drafted: z.boolean().default(false),
  reviewed_by: z.string().nullable(),
  field_id: z.string(),
});

export const CareerProfileSchema = makeEntitySchema({
  career_id: z.string(),
  interest_w: z.object({
    R: z.number(),
    I: z.number(),
    A: z.number(),
    S: z.number(),
    E: z.number(),
    C: z.number(),
  }),
  aptitude_w: z.object({
    num: z.number(),
    log: z.number(),
    ver: z.number(),
    spa: z.number(),
  }),
  trait_w: z.object({
    focus: z.number(),
    persistence: z.number(),
    structure: z.number(),
    ambiguity: z.number(),
    collaboration: z.number(),
    communication: z.number(),
    pressure: z.number(),
    handson: z.number(),
  }),
  value_tags: z.array(z.string()),
  tryout_families: z.array(z.string()),
  strength_text: z.record(z.string(), z.string()),
  gap_text: z.record(z.string(), z.string()),
  profile_version: z.string(),
  reviewed_by: z.string().nullable(),
});

export const DegreeSchema = makeEntitySchema({
  id: z.string(),
  name: z.string(),
  abbrev: z.string(),
  level: z.enum(["associate", "bachelor_4y", "bachelor_5y", "other"]),
  domain_ids: z.array(z.string()),
  duration_years: z.number(),
  credit_hours_range: z.object({ min: z.number(), max: z.number() }),
  licensure_required: z.boolean().nullable(),
  accreditation_council: z.string().nullable(),
  curriculum_url: z.string().url().nullable(),
  typical_entry: z.object({
    accepted_fsc_groups: z.array(z.string()),
    subject_notes: z.string().nullable(),
  }),
  related_career_ids: z.array(z.string()),
  skills: z.array(z.string()),
  tier: z.enum(["A", "B", "C"]),
});

export const UniversitySchema = makeEntitySchema({
  id: z.string(),
  name: z.string(),
  name_ur: z.string().nullable(),
  province: z.string(),
  city: z.string(),
  sector: z.enum(["public", "private", "dai"]),
  hec_recognized: z.boolean(),
  recognition_notes: z.string().nullable(),
  validity_date: z.string().nullable(),
  website_url: z.string().url().nullable(),
  admissions_url: z.string().url().nullable(),
  hec_profile_url: z.string().url().nullable().optional(),
  website_source_url: z.string().url().nullable().optional(),
  logo_url: z.string().url().nullable(),
});

export const CampusSchema = makeEntitySchema({
  id: z.string(),
  university_id: z.string(),
  name: z.string(),
  city: z.string(),
  is_main: z.boolean(),
});

export const ProgramFeeSchema = z.object({
  label: z.string().min(1),
  amount: z.number().nonnegative(),
  currency: z.string().nullable(),
  frequency: z.enum(["one_time", "per_semester", "per_year", "per_month", "per_credit_hour", "total", "unknown"]),
  source_url: z.string().url(),
  last_verified: z.string().datetime(),
});

export const ProgramCourseSchema = z.object({
  semester_number: z.number().int().positive().nullable(),
  code: z.string().min(1),
  title: z.string().min(1),
  credit_hours: z.number().nonnegative().nullable(),
  course_type: z.string().nullable(),
});

export const ProgramOfferingSchema = makeEntitySchema({
  id: z.string(),
  university_id: z.string(),
  campus_id: z.string().nullable(),
  degree_id: z.string().nullable(),
  discipline_id: z.string().nullable().optional(),
  raw_program_name: z.string(),
  shift: z.enum(["morning", "evening", "weekend", "online"]).nullable(),
  admissions_status: z.enum(["open", "closed", "suspended", "unknown"]),
  recognition_status: z.enum(["recognized", "restricted", "unknown"]),
  recognition_note: z.string().nullable(),
  accreditation: z.object({
    council: z.string(),
    status: z.enum(["accredited", "not_accredited", "unknown"]),
    valid_until: z.string().nullable(),
    source_url: z.string().url().nullable(),
  }).nullable(),
  official_program_url: z.string().url().nullable(),
  credit_hours: z.number().nonnegative().nullable(),
  duration_years: z.number().positive().nullable(),
  semester_count: z.number().int().positive().nullable().optional(),
  course_count: z.number().int().nonnegative().nullable().optional(),
  academic_system: z.enum(["semester", "annual", "trimester", "unknown"]).nullable().optional(),
  courses: z.array(ProgramCourseSchema).optional(),
  course_details_source_url: z.string().url().nullable().optional(),
  course_details_last_verified: z.string().datetime().nullable().optional(),
  fees: z.array(ProgramFeeSchema).optional(),
  exam_components: z.array(z.string()).optional(),
  exam_pattern_source_url: z.string().url().nullable().optional(),
  exam_pattern_last_verified: z.string().datetime().nullable().optional(),
  last_seen_on_official_site: z.string().datetime().nullable(),
});

export const EntryTestSchema = makeEntitySchema({
  id: z.string(),
  name: z.string(),
  short_name: z.string(),
  conducted_by: z.string(),
  used_for: z.array(z.string()),
  format: z.string(),
  weightage: z.number().nullable(),
  registration_url: z.string().url().nullable(),
  past_papers_url: z.string().url().nullable(),
  syllabus_url: z.string().url().nullable(),
  score_validity_years: z.number().nullable(),
});

export const DomainSchema = makeEntitySchema({
  id: z.string(),
  name_en: z.string(),
  name_ur: z.string().nullable(),
  description: z.string().nullable(),
  parent_id: z.string().nullable(),
});

export const DegreeTypeSchema = DegreeSchema;

export const AliasMapSchema = makeEntitySchema({
  alias: z.string(),
  degree_id: z.string(),
  confidence: z.number().min(0).max(1),
  added_by: z.string(),
});

export const UnmappedProgramSchema = makeEntitySchema({
  id: z.string().optional(),
  raw_name: z.string(),
  university_id: z.string(),
  campus_id: z.string().nullable(),
  suggested_degree_id: z.string().nullable(),
  status: z.enum(["pending", "mapped", "new_degree_needed"]),
  reviewed_by: z.string().nullable(),
});

export const AlternativeEdgeSchema = makeEntitySchema({
  from_type: z.enum(["degree", "career", "program"]),
  from_id: z.string(),
  to_type: z.enum(["degree", "career", "program"]),
  to_id: z.string(),
  relation: z.enum(["closest_alternative", "broader", "narrower", "cross_over", "bridge", "route"]),
  reason_en: z.string(),
  reason_ur: z.string().nullable(),
  what_changes: z.array(z.string()),
  switch_difficulty: z.enum(["easy", "moderate", "hard"]),
  basis: z.enum(["computed", "curated"]),
  curated_by: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});

export const PathwayRouteSchema = makeEntitySchema({
  career_id: z.string(),
  steps: z.array(z.object({
    type: z.enum(["degree", "associate_degree", "diploma", "licence_exam", "apprenticeship", "service_exam"]),
    detail: z.string(),
  })),
  typical_duration: z.string(),
  cost_notes: z.string().nullable(),
  requirements: z.string().nullable(),
  source: z.string(),
});

export type Field = z.infer<typeof FieldSchema>;
export type Career = z.infer<typeof CareerSchema>;
export type CareerProfile = z.infer<typeof CareerProfileSchema>;
export type Degree = z.infer<typeof DegreeSchema>;
export type University = z.infer<typeof UniversitySchema>;
export type Campus = z.infer<typeof CampusSchema>;
export type ProgramFee = z.infer<typeof ProgramFeeSchema>;
export type ProgramCourse = z.infer<typeof ProgramCourseSchema>;
export type ProgramOffering = z.infer<typeof ProgramOfferingSchema>;
export type EntryTest = z.infer<typeof EntryTestSchema>;
export type Domain = z.infer<typeof DomainSchema>;
export type DegreeType = z.infer<typeof DegreeTypeSchema>;
export type AliasMap = z.infer<typeof AliasMapSchema>;
export type UnmappedProgram = z.infer<typeof UnmappedProgramSchema>;
export type AlternativeEdge = z.infer<typeof AlternativeEdgeSchema>;
export type PathwayRoute = z.infer<typeof PathwayRouteSchema>;