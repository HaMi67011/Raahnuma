import { z } from "zod";
import { makeEntitySchema } from "../trust/trust-fields";

export const SourceTypeSchema = z.enum([
  "hec_universities",
  "hec_university_profiles",
  "hec_curricula",
  "university_admissions",
  "university_academics",
  "university_programs",
  "university_fees",
]);

export const SourceContentTypeSchema = z.enum(["html", "pdf", "docx", "doc"]);
export const SourceScheduleSchema = z.enum(["daily", "weekly", "yearly"]);

export const SourceFetchStateSchema = z.object({
  etag: z.string().nullable(),
  last_modified: z.string().nullable(),
  last_checked_at: z.string().datetime().nullable(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
});

export const SourceRegistryEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.string().url(),
  source_type: SourceTypeSchema,
  university_id: z.string().nullable(),
  enabled: z.boolean(),
  schedule: SourceScheduleSchema,
  content_type: SourceContentTypeSchema,
  official: z.boolean(),
  allowed_hosts: z.array(z.string().min(1)).min(1),
  selectors: z.record(z.string(), z.string()),
  patterns: z.record(z.string(), z.string()).default({}),
  robots_policy: z.object({
    respect: z.boolean(),
    user_agent: z.string().min(1),
    request_delay_ms: z.number().int().min(0).max(60_000),
  }),
  verified_snapshot: z.object({
    path: z.string().regex(/^source-snapshots\/[a-z0-9][a-z0-9._-]*\.html$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    retrieved_at: z.string().datetime(),
    source_url: z.string().url(),
    robots_status: z.literal("not_found"),
    verification_method: z.literal("normalized_official_text"),
    notes: z.string().min(1),
  }).optional(),
  fetch_state: SourceFetchStateSchema,
});

export const SourceRegistrySchema = z.object({
  version: z.number().int().positive(),
  updated_at: z.string().datetime(),
  sources: z.array(SourceRegistryEntrySchema).min(1),
}).superRefine((registry, context) => {
  const ids = new Set<string>();
  for (const [index, source] of registry.sources.entries()) {
    if (ids.has(source.id)) {
      context.addIssue({
        code: "custom",
        path: ["sources", index, "id"],
        message: "Source IDs must be unique",
      });
    }
    ids.add(source.id);

    if (["university_admissions", "university_academics", "university_programs", "university_fees"].includes(source.source_type) && !source.university_id) {
      context.addIssue({
        code: "custom",
        path: ["sources", index, "university_id"],
        message: "University sources require a university ID",
      });
    }

    if (!["university_admissions", "university_academics", "university_programs", "university_fees"].includes(source.source_type) && source.university_id !== null) {
      context.addIssue({
        code: "custom",
        path: ["sources", index, "university_id"],
        message: "HEC catalog sources cannot be assigned to one university",
      });
    }

    if (source.verified_snapshot) {
      if (source.verified_snapshot.source_url !== source.url) {
        context.addIssue({
          code: "custom",
          path: ["sources", index, "verified_snapshot", "source_url"],
          message: "Verified snapshot source URL must exactly match the registered source URL",
        });
      }
      if (source.content_type !== "html") {
        context.addIssue({
          code: "custom",
          path: ["sources", index, "verified_snapshot"],
          message: "Verified text snapshots are supported only for HTML sources",
        });
      }
    }
  }
});

export const SourceRunStatusSchema = z.enum([
  "success",
  "unchanged",
  "failed",
  "robots_denied",
  "skipped",
]);

export const SourceRunSchema = z.object({
  id: z.string().min(1),
  source_id: z.string().min(1),
  source_url: z.string().url(),
  started_at: z.string().datetime(),
  finished_at: z.string().datetime(),
  status: SourceRunStatusSchema,
  http_status: z.number().int().nullable(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  record_counts: z.record(z.string(), z.number().int().min(0)),
  warnings: z.array(z.string()),
  error: z.string().nullable(),
});

export const CurriculumRevisionSchema = z.object({
  name: z.string().min(1),
  revision_year: z.number().int().nullable(),
  curriculum_url: z.string().url().nullable(),
  draft: z.boolean(),
});

export const CurriculumDisciplineSchema = makeEntitySchema({
  id: z.string().min(1),
  name: z.string().min(1),
  revision_year: z.number().int().nullable(),
  degree_levels: z.array(z.string().min(1)),
  curriculum_url: z.string().url().nullable(),
  draft: z.boolean().default(false),
  canonical_key: z.string().min(1).optional(),
  aliases: z.array(z.string().min(1)).optional(),
  revision_history: z.array(CurriculumRevisionSchema).optional(),
});

export const CurriculumCourseSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  credit_hours: z.number().nonnegative().nullable(),
  course_type: z.string().nullable(),
});

export const CurriculumSemesterSchema = z.object({
  number: z.number().int().positive(),
  label: z.string().nullable(),
  total_credit_hours: z.number().nonnegative().nullable(),
  courses: z.array(CurriculumCourseSchema),
});

export const CurriculumDetailSchema = makeEntitySchema({
  id: z.string().min(1),
  discipline_id: z.string().min(1),
  degree_level: z.string().nullable(),
  duration_years: z.number().positive().nullable(),
  semester_count: z.number().int().positive().nullable(),
  course_count: z.number().int().nonnegative().nullable(),
  total_credit_hours: z.number().nonnegative().nullable(),
  academic_system: z.enum(["semester", "annual", "trimester", "unknown"]),
  semesters: z.array(CurriculumSemesterSchema),
  extraction_status: z.enum(["extracted", "not_stated", "unsupported", "failed"]),
  counting_method: z.string().nullable(),
  draft: z.boolean(),
});

export const UniversityWebsiteScrapeStatusSchema = z.enum([
  "pending",
  "scraped",
  "partial",
  "unreachable",
  "robots_denied",
]);

export const UniversityWebsiteDiscoveredUrlsSchema = z.object({
  admissions: z.array(z.string().url()).default([]),
  programs: z.array(z.string().url()).default([]),
  fees: z.array(z.string().url()).default([]),
  courses: z.array(z.string().url()).default([]),
  academics: z.array(z.string().url()).default([]),
});

export const UniversityWebsiteExtractedSummarySchema = z.object({
  programs_count: z.number().int().min(0).default(0),
  offerings_with_courses: z.number().int().min(0).default(0),
  offerings_with_fees: z.number().int().min(0).default(0),
  total_courses: z.number().int().min(0).default(0),
  total_fees: z.number().int().min(0).default(0),
  deadlines_count: z.number().int().min(0).default(0),
});

export const UniversityWebsiteRecordSchema = z.object({
  university_id: z.string().min(1),
  university_name: z.string().min(1),
  city: z.string().min(1),
  province: z.string().min(1),
  sector: z.enum(["public", "private"]),
  hec_profile_url: z.string().url().nullable(),
  hec_website_url: z.string().url().nullable(),
  resolved_website_url: z.string().url().nullable(),
  allowed_hosts: z.array(z.string().min(1)).default([]),
  discovered_urls: UniversityWebsiteDiscoveredUrlsSchema,
  scrape_schedule: SourceScheduleSchema.default("yearly"),
  last_scraped_at: z.string().datetime().nullable(),
  next_refresh_at: z.string().datetime().nullable(),
  scrape_status: UniversityWebsiteScrapeStatusSchema,
  http_status: z.number().int().nullable(),
  error: z.string().nullable(),
  extracted_summary: UniversityWebsiteExtractedSummarySchema,
});

export const UniversityWebsiteRegistrySchema = z.object({
  version: z.number().int().positive(),
  refresh_interval_days: z.number().int().positive().default(365),
  updated_at: z.string().datetime(),
  records: z.array(UniversityWebsiteRecordSchema),
});

export type SourceType = z.infer<typeof SourceTypeSchema>;
export type SourceContentType = z.infer<typeof SourceContentTypeSchema>;
export type SourceSchedule = z.infer<typeof SourceScheduleSchema>;
export type SourceFetchState = z.infer<typeof SourceFetchStateSchema>;
export type SourceRegistryEntry = z.infer<typeof SourceRegistryEntrySchema>;
export type SourceRegistry = z.infer<typeof SourceRegistrySchema>;
export type SourceRunStatus = z.infer<typeof SourceRunStatusSchema>;
export type SourceRun = z.infer<typeof SourceRunSchema>;
export type CurriculumRevision = z.infer<typeof CurriculumRevisionSchema>;
export type CurriculumDiscipline = z.infer<typeof CurriculumDisciplineSchema>;
export type CurriculumCourse = z.infer<typeof CurriculumCourseSchema>;
export type CurriculumSemester = z.infer<typeof CurriculumSemesterSchema>;
export type CurriculumDetail = z.infer<typeof CurriculumDetailSchema>;
export type UniversityWebsiteScrapeStatus = z.infer<typeof UniversityWebsiteScrapeStatusSchema>;
export type UniversityWebsiteDiscoveredUrls = z.infer<typeof UniversityWebsiteDiscoveredUrlsSchema>;
export type UniversityWebsiteExtractedSummary = z.infer<typeof UniversityWebsiteExtractedSummarySchema>;
export type UniversityWebsiteRecord = z.infer<typeof UniversityWebsiteRecordSchema>;
export type UniversityWebsiteRegistry = z.infer<typeof UniversityWebsiteRegistrySchema>;
