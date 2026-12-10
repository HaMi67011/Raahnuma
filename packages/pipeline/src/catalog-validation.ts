import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CurriculumDetailSchema,
  CurriculumDisciplineSchema,
  DegreeSchema,
  DeadlineSchema,
  MeritRecordSchema,
  ProgramOfferingSchema,
  SourceRegistrySchema,
  SourceRunSchema,
  UniversitySchema,
  UnmappedProgramSchema,
} from "@raahnuma/schema";
import type { PublishedCatalog } from "./types";
import { normalizeCurriculumName } from "./curriculum-identity";
import { assertOfficialUrl } from "./robots";
import { loadCatalogFromLocalDb } from "./db";

export const GENERATED_FILES = {
  universities: "universities.json",
  curriculumDisciplines: "curriculum-disciplines.json",
  curriculumDetails: "curriculum-details.json",
  degrees: "degrees.json",
  programOfferings: "program-offerings.json",
  deadlines: "deadlines.json",
  meritRecords: "merit-records.json",
  sourceRuns: "source-runs.json",
  unmappedPrograms: "unmapped-programs.json",
  universitySources: "university-sources.json",
} as const;

export function readJsonArray<T>(filePath: string): T[] {
  if (!existsSync(filePath)) return [];
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`${filePath}: expected a JSON array`);
  return parsed as T[];
}

export function readGeneratedCatalog(dataDir: string): PublishedCatalog {
  const generatedDir = join(dataDir, "generated");
  const uniJsonPath = join(generatedDir, GENERATED_FILES.universities);

  if (!existsSync(uniJsonPath)) {
    const dbPath = join(dataDir, "raahnuma.db");
    const dbCatalog = existsSync(dbPath) ? loadCatalogFromLocalDb(dbPath) : null;
    if (dbCatalog && dbCatalog.universities.length > 0) {
      return dbCatalog;
    }
  }

  const universitySourcesPath = generatedDir + "/" + GENERATED_FILES.universitySources;
  const universitySources = existsSync(universitySourcesPath)
    ? JSON.parse(readFileSync(universitySourcesPath, "utf8"))
    : { version: 1, updated_at: new Date(0).toISOString(), sources: [] };

  return {
    universities: readJsonArray(generatedDir + "/" + GENERATED_FILES.universities),
    curriculumDisciplines: readJsonArray(generatedDir + "/" + GENERATED_FILES.curriculumDisciplines),
    curriculumDetails: readJsonArray(generatedDir + "/" + GENERATED_FILES.curriculumDetails),
    degrees: readJsonArray(generatedDir + "/" + GENERATED_FILES.degrees),
    programOfferings: readJsonArray(generatedDir + "/" + GENERATED_FILES.programOfferings),
    deadlines: readJsonArray(generatedDir + "/" + GENERATED_FILES.deadlines),
    meritRecords: readJsonArray(generatedDir + "/" + GENERATED_FILES.meritRecords),
    sourceRuns: readJsonArray(generatedDir + "/" + GENERATED_FILES.sourceRuns),
    unmappedPrograms: readJsonArray(generatedDir + "/" + GENERATED_FILES.unmappedPrograms),
    universitySources,
  };
}

function schemaErrors(label: string, records: unknown[], schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } } }): string[] {
  const errors: string[] = [];
  records.forEach((record, index) => {
    const result = schema.safeParse(record);
    if (!result.success) {
      errors.push(...(result.error?.issues ?? []).map(issue => `${label}[${index}].${issue.path.join(".")}: ${issue.message}`));
    }
  });
  return errors;
}

export function validateGeneratedCatalog(catalog: PublishedCatalog): string[] {
  const errors = [
    ...schemaErrors("universities", catalog.universities, UniversitySchema),
    ...schemaErrors("curriculum-disciplines", catalog.curriculumDisciplines, CurriculumDisciplineSchema),
    ...schemaErrors("curriculum-details", catalog.curriculumDetails, CurriculumDetailSchema),
    ...schemaErrors("degrees", catalog.degrees, DegreeSchema),
    ...schemaErrors("program-offerings", catalog.programOfferings, ProgramOfferingSchema),
    ...schemaErrors("deadlines", catalog.deadlines, DeadlineSchema),
    ...schemaErrors("merit-records", catalog.meritRecords, MeritRecordSchema),
    ...schemaErrors("source-runs", catalog.sourceRuns, SourceRunSchema),
    ...schemaErrors("unmapped-programs", catalog.unmappedPrograms, UnmappedProgramSchema),
  ];

  const universityIds = new Set(catalog.universities.map(university => university.id));
  const degreeIds = new Set(catalog.degrees.map(degree => degree.id));
  const disciplineIds = new Set(catalog.curriculumDisciplines.map(discipline => discipline.id));
  const programIds = new Set(catalog.programOfferings.map(program => program.id));

  for (const program of catalog.programOfferings) {
    if (!universityIds.has(program.university_id)) errors.push(`Program ${program.id} references unknown university ${program.university_id}`);
    if (program.degree_id !== null && !degreeIds.has(program.degree_id)) errors.push(`Program ${program.id} references unknown degree ${program.degree_id}`);
    if (program.discipline_id && !disciplineIds.has(program.discipline_id)) errors.push(`Program ${program.id} references unknown discipline ${program.discipline_id}`);
    if (program.degree_id === null && !program.discipline_id) errors.push(`Program ${program.id} has no degree or discipline mapping`);
    if (program.trust.status === "NEEDS_REVIEW") errors.push(`Program ${program.id} is marked NEEDS_REVIEW and cannot be published`);
    const hasExamPattern = (program.academic_system !== null && program.academic_system !== undefined && program.academic_system !== "unknown")
      || Boolean(program.exam_components?.length);
    if (hasExamPattern && !program.exam_pattern_source_url) errors.push(`Program ${program.id} exam pattern lacks an official source`);
    if (program.exam_pattern_source_url && !program.exam_pattern_last_verified) errors.push(`Program ${program.id} exam pattern lacks a verification timestamp`);
    if (program.exam_pattern_source_url && !hasExamPattern) errors.push(`Program ${program.id} exam-pattern source has no published pattern`);
    const hasCourseFacts = Boolean(program.courses?.length) || program.semester_count != null || program.course_count != null;
    if (hasCourseFacts && !program.course_details_source_url) errors.push(`Program ${program.id} course details lack an official source`);
    if (program.course_details_source_url && !program.course_details_last_verified) errors.push(`Program ${program.id} course details lack a verification timestamp`);
    if (program.course_details_source_url && !hasCourseFacts) errors.push(`Program ${program.id} course-detail source has no published course facts`);
    for (const fee of program.fees ?? []) {
      if (!fee.source_url || !fee.last_verified) errors.push(`Program ${program.id} fee ${fee.label} lacks official provenance`);
    }
  }
  for (const deadline of catalog.deadlines) {
    if (!programIds.has(deadline.program_id)) errors.push(`Deadline references unknown program ${deadline.program_id}`);
    if (deadline.timezone !== "Asia/Karachi") errors.push(`Deadline for ${deadline.program_id} must use Asia/Karachi`);
    if (deadline.certainty !== "official") errors.push(`Deadline for ${deadline.program_id} is not an official date`);
    if (deadline.trust.status === "NEEDS_REVIEW") errors.push(`Deadline for ${deadline.program_id} is marked NEEDS_REVIEW`);
  }
  for (const merit of catalog.meritRecords) {
    if (!programIds.has(merit.program_id)) errors.push(`Merit record references unknown program ${merit.program_id}`);
    if (!Number.isFinite(merit.closing_aggregate) || merit.closing_aggregate <= 0 || merit.closing_aggregate > merit.scale_max) {
      errors.push(`Merit record for ${merit.program_id} has an invalid closing aggregate`);
    }
    if (!merit.cycle_label.trim() || !merit.list_round.trim() || !merit.seat_type.trim() || !merit.source_url) {
      errors.push(`Merit record for ${merit.program_id} lacks cycle, list round, seat type, or official source`);
    }
    if (merit.trust.status === "NEEDS_REVIEW") errors.push(`Merit record for ${merit.program_id} is marked NEEDS_REVIEW`);
  }
  for (const unmapped of catalog.unmappedPrograms) {
    if (!universityIds.has(unmapped.university_id)) errors.push(`Unmapped program ${unmapped.id} references unknown university ${unmapped.university_id}`);
  }
  const canonicalKeys = new Map<string, string>();
  const aliasOwners = new Map<string, string>();
  for (const curriculum of catalog.curriculumDisciplines) {
    if (curriculum.trust.status === "NEEDS_REVIEW") errors.push(`Curriculum ${curriculum.id} is marked NEEDS_REVIEW`);
    if (curriculum.canonical_key) {
      const existing = canonicalKeys.get(curriculum.canonical_key);
      if (existing && existing !== curriculum.id) errors.push(`Duplicate curriculum canonical key: ${curriculum.canonical_key}`);
      canonicalKeys.set(curriculum.canonical_key, curriculum.id);
    }
    for (const alias of [curriculum.name, ...(curriculum.aliases ?? [])]) {
      const normalized = normalizeCurriculumName(alias);
      const existing = aliasOwners.get(normalized);
      if (existing && existing !== curriculum.id) errors.push(`Ambiguous curriculum alias: ${alias}`);
      aliasOwners.set(normalized, curriculum.id);
    }
  }

  const detailKeys = new Set<string>();
  for (const detail of catalog.curriculumDetails) {
    if (!disciplineIds.has(detail.discipline_id)) errors.push(`Curriculum detail ${detail.id} references unknown discipline ${detail.discipline_id}`);
    if (detail.trust.status === "NEEDS_REVIEW") errors.push(`Curriculum detail ${detail.id} is marked NEEDS_REVIEW`);
    const discipline = catalog.curriculumDisciplines.find(item => item.id === detail.discipline_id);
    if (discipline && detail.draft !== discipline.draft) errors.push(`Curriculum detail ${detail.id} draft status does not match its latest discipline revision`);
    if (detail.extraction_status === "extracted") {
      const detailSourceUrl = detail.trust.source_url;
      if (discipline && detailSourceUrl !== discipline.curriculum_url) errors.push(`Curriculum detail ${detail.id} does not use the selected latest curriculum document`);
      if (!detailSourceUrl || detail.trust.status !== "VERIFIED" || !detail.trust.verified_by || !detail.trust.snapshot_ref) {
        errors.push(`Extracted curriculum detail ${detail.id} lacks official verified provenance`);
      }
      if (detailSourceUrl) {
        try {
          assertOfficialUrl(detailSourceUrl, ["hec.gov.pk", "accaglobal.com", "icap.org.pk", "pmdc.pk"]);
        } catch {
          errors.push(`Extracted curriculum detail ${detail.id} does not use an official HEC or qualification-body document`);
        }
      }
      if (detail.duration_years === null && detail.semester_count === null && detail.course_count === null
        && detail.total_credit_hours === null && detail.semesters.length === 0) {
        errors.push(`Extracted curriculum detail ${detail.id} contains no verified facts`);
      }
    }
    const key = `${detail.discipline_id}|${detail.degree_level ?? ""}`;
    if (detailKeys.has(key)) errors.push(`Duplicate curriculum detail for ${key}`);
    detailKeys.add(key);
  }

  if (catalog.universitySources.sources.length > 0) {
    const registryResult = SourceRegistrySchema.safeParse(catalog.universitySources);
    if (!registryResult.success) {
      errors.push(...registryResult.error.issues.map(issue => `university-sources.${issue.path.join(".")}: ${issue.message}`));
    }
    for (const source of catalog.universitySources.sources) {
      const university = source.source_type === "hec_university_profiles"
        ? catalog.universities.find(item => item.hec_profile_url === source.url)
        : catalog.universities.find(item => item.id === source.university_id);
      if (source.source_type === "hec_university_profiles") {
        if (source.url !== university?.hec_profile_url || !source.official) errors.push(`HEC profile source ${source.id} lacks matching official profile provenance`);
      } else if (!university?.website_url || !university.website_source_url) {
        errors.push(`University source ${source.id} has no HEC-supplied website provenance`);
      } else {
        try {
          assertOfficialUrl(university.website_source_url, ["hec.gov.pk"]);
          const websiteHost = new URL(university.website_url).hostname.toLowerCase().replace(/^www\./, "");
          const sourceHost = new URL(source.url).hostname.toLowerCase();
          const onOfficialHost = sourceHost === websiteHost || sourceHost.endsWith(`.${websiteHost}`);
          if (!onOfficialHost || !source.official) errors.push(`University source ${source.id} is not on its HEC-supplied official host`);
          assertOfficialUrl(source.url, [websiteHost]);
        } catch {
          errors.push(`University source ${source.id} has an invalid official URL`);
        }
      }
    }
  }

  const idCollections: Array<[string, Array<{ id?: unknown }>]> = [
    ["universities", catalog.universities],
    ["curriculum-disciplines", catalog.curriculumDisciplines],
    ["curriculum-details", catalog.curriculumDetails],
    ["degrees", catalog.degrees],
    ["program-offerings", catalog.programOfferings],
    ["deadlines", catalog.deadlines],
    ["merit-records", catalog.meritRecords],
    ["source-runs", catalog.sourceRuns],
    ["unmapped-programs", catalog.unmappedPrograms],
  ];
  for (const [label, records] of idCollections) {
    const ids = new Set<string>();
    for (const record of records) {
      if (typeof record.id !== "string" || !record.id) continue;
      if (ids.has(record.id)) errors.push(`${label}: duplicate ID ${record.id}`);
      ids.add(record.id);
    }
  }

  return errors;
}
