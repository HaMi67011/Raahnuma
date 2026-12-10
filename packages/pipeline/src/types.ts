import type {
  CurriculumDiscipline,
  CurriculumDetail,
  Deadline,
  MeritRecord,
  ProgramOffering,
  SourceRegistryEntry,
  SourceRun,
  University,
  UnmappedProgram,
} from "@raahnuma/schema";
import type { CurriculumAliasConfig } from "./curriculum-identity";

export interface FetchedSource {
  url: string;
  status: number;
  headers: Headers;
  buffer: Buffer;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface AdapterContext {
  source: SourceRegistryEntry;
  html: string | null;
  text: string;
  retrievedAt: string;
  contentHash: string;
  aliases: ReadonlyMap<string, string>;
  curriculumAliases?: CurriculumAliasConfig;
  curriculumDisciplines?: CurriculumDiscipline[];
  existingPrograms?: ProgramOffering[];
}

export interface AdapterResult {
  universities: University[];
  curriculumDisciplines: CurriculumDiscipline[];
  programOfferings: ProgramOffering[];
  deadlines: Deadline[];
  meritRecords: MeritRecord[];
  unmappedPrograms: UnmappedProgram[];
  warnings: string[];
}

export interface SourceCheckResult {
  run: SourceRun;
  html: string | null;
  text: string;
  contentHash: string | null;
  finalUrl: string;
  etag: string | null;
  lastModified: string | null;
}

export interface PublishedCatalog {
  universities: University[];
  curriculumDisciplines: CurriculumDiscipline[];
  curriculumDetails: CurriculumDetail[];
  degrees: import("@raahnuma/schema").Degree[];
  programOfferings: ProgramOffering[];
  deadlines: Deadline[];
  meritRecords: MeritRecord[];
  sourceRuns: SourceRun[];
  unmappedPrograms: UnmappedProgram[];
  universitySources: import("@raahnuma/schema").SourceRegistry;
}

export interface IngestionReport {
  catalog: PublishedCatalog;
  changedFiles: string[];
  runs: SourceRun[];
}

export const emptyAdapterResult = (): AdapterResult => ({
  universities: [],
  curriculumDisciplines: [],
  programOfferings: [],
  deadlines: [],
  meritRecords: [],
  unmappedPrograms: [],
  warnings: [],
});
