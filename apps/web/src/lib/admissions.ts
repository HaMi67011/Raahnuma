import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import type {
  CurriculumDiscipline,
  Degree,
  Deadline,
  MeritRecord,
  ProgramOffering,
  SourceRegistry,
  SourceRun,
  University,
} from '@raahnuma/schema';
import { loadEffectiveSourceRegistry, validateSources, type PublishedCatalog } from '@raahnuma/pipeline';

export const ADMISSIONS_PAGE_SIZE = 24;

export type AdmissionsStatusFilter = ProgramOffering['admissions_status'] | 'all';
export type DeadlineWindow = 'all' | 'next_7_days' | 'next_30_days' | 'next_90_days';

export interface AdmissionsQuery {
  university?: string;
  degree?: string;
  discipline?: string;
  status?: string;
  deadline?: string;
  q?: string;
  page?: string | number;
}

export interface AdmissionsProgram {
  offering: ProgramOffering;
  university: University;
  degree: Degree | CurriculumDiscipline;
  deadlines: Deadline[];
  meritRecords: MeritRecord[];
}

export interface AdmissionsSourceHealth {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  schedule: string;
  latestRun: SourceRun | null;
}

export interface AdmissionsPayload {
  generatedAt: string;
  query: {
    university: string;
    degree: string;
    discipline: string;
    status: AdmissionsStatusFilter;
    deadline: DeadlineWindow;
    q: string;
    page: number;
  };
  filterOptions: {
    universities: Array<{ id: string; name: string }>;
    degrees: Array<{ id: string; name: string }>;
    disciplines: Array<{ id: string; name: string }>;
  };
  summary: {
    universities: number;
    programs: number;
    curriculumDisciplines: number;
    deadlines: number;
    meritRecords: number;
    unmappedPrograms: number;
    monitoredSources: number;
    healthySources: number;
  };
  sources: AdmissionsSourceHealth[];
  universities: University[];
  curriculumDisciplines: CurriculumDiscipline[];
  programs: AdmissionsProgram[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

const STATUS_FILTERS = new Set<AdmissionsStatusFilter>(['all', 'open', 'closed', 'suspended', 'unknown']);
const DEADLINE_WINDOWS = new Set<DeadlineWindow>(['all', 'next_7_days', 'next_30_days', 'next_90_days']);

function cleanFilter(value: string | undefined): string {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

function normalizeQuery(query: AdmissionsQuery) {
  const status = cleanFilter(query.status) as AdmissionsStatusFilter;
  const deadline = cleanFilter(query.deadline) as DeadlineWindow;
  const requestedPage = Number(query.page ?? 1);
  return {
    university: cleanFilter(query.university),
    degree: cleanFilter(query.degree),
    discipline: cleanFilter(query.discipline),
    status: STATUS_FILTERS.has(status) ? status : 'all' as AdmissionsStatusFilter,
    deadline: DEADLINE_WINDOWS.has(deadline) ? deadline : 'all' as DeadlineWindow,
    q: cleanFilter(query.q).toLowerCase(),
    page: Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1,
  };
}

function latestRuns(catalog: PublishedCatalog): Map<string, SourceRun> {
  const latest = new Map<string, SourceRun>();
  for (const run of catalog.sourceRuns) {
    const previous = latest.get(run.source_id);
    if (!previous || Date.parse(run.started_at) > Date.parse(previous.started_at)) latest.set(run.source_id, run);
  }
  return latest;
}

function deadlineMatches(deadline: Deadline, window: DeadlineWindow, now: Date): boolean {
  if (window === 'all') return true;
  const timestamp = Date.parse(deadline.date);
  if (!Number.isFinite(timestamp) || timestamp < now.getTime()) return false;
  const days = window === 'next_7_days' ? 7 : window === 'next_30_days' ? 30 : 90;
  return timestamp <= now.getTime() + days * 24 * 60 * 60 * 1000;
}

export function buildAdmissionsPayload(
  catalog: PublishedCatalog,
  registry: SourceRegistry,
  inputQuery: AdmissionsQuery = {},
  now = new Date()
): AdmissionsPayload {
  const query = normalizeQuery(inputQuery);
  const universitiesById = new Map(catalog.universities.map(university => [university.id, university]));
  const degreesById = new Map(catalog.degrees.map(degree => [degree.id, degree]));
  const disciplinesById = new Map(catalog.curriculumDisciplines.map(discipline => [discipline.id, discipline]));
  const runs = latestRuns(catalog);
  const programFiltersActive = Boolean(query.degree || query.discipline || query.status !== 'all' || query.deadline !== 'all');

  const programs: AdmissionsProgram[] = [];
  for (const offering of catalog.programOfferings) {
    const university = universitiesById.get(offering.university_id);
    const assessmentDegree = offering.degree_id ? degreesById.get(offering.degree_id) : null;
    const discipline = offering.discipline_id ? disciplinesById.get(offering.discipline_id) : null;
    const degree = assessmentDegree ?? discipline;
    if (!university || !degree) continue;
    if (query.university && offering.university_id !== query.university) continue;
    if (query.degree && offering.degree_id !== query.degree) continue;
    if (query.discipline && offering.discipline_id !== query.discipline) continue;
    if (query.status !== 'all' && offering.admissions_status !== query.status) continue;
    if (query.q) {
      const searchable = `${offering.raw_program_name} ${university.name} ${degree.name}`.toLowerCase();
      if (!searchable.includes(query.q)) continue;
    }

    const offeringDeadlines = catalog.deadlines
      .filter(deadline => deadline.program_id === offering.id && deadlineMatches(deadline, query.deadline, now))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    if (query.deadline !== 'all' && offeringDeadlines.length === 0) continue;

    programs.push({
      offering,
      university,
      degree,
      deadlines: offeringDeadlines,
      meritRecords: catalog.meritRecords
        .filter(record => record.program_id === offering.id)
        .sort((a, b) => b.cycle_label.localeCompare(a.cycle_label) || a.list_round.localeCompare(b.list_round)),
    });
  }
  programs.sort((a, b) => a.university.name.localeCompare(b.university.name) || a.offering.raw_program_name.localeCompare(b.offering.raw_program_name));

  const matchingUniversityIds = new Set(programs.map(program => program.offering.university_id));
  const universities = catalog.universities
    .filter(university => {
      if (query.university && university.id !== query.university) return false;
      if (programFiltersActive && !matchingUniversityIds.has(university.id)) return false;
      if (query.q && !`${university.name} ${university.city} ${university.province}`.toLowerCase().includes(query.q)) return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const curriculumDisciplines = catalog.curriculumDisciplines
    .filter(discipline => {
      if (query.discipline && discipline.id !== query.discipline) return false;
      if (query.q && !discipline.name.toLowerCase().includes(query.q)) return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalPages = Math.max(1, Math.ceil(universities.length / ADMISSIONS_PAGE_SIZE));
  const page = Math.min(query.page, totalPages);
  const paginatedUniversities = universities.slice((page - 1) * ADMISSIONS_PAGE_SIZE, page * ADMISSIONS_PAGE_SIZE);
  const sources = registry.sources.map(source => ({
    id: source.id,
    name: source.name,
    url: source.url,
    enabled: source.enabled,
    schedule: source.schedule,
    latestRun: runs.get(source.id) ?? null,
  }));
  const unmappedPrograms = catalog.unmappedPrograms.filter(program => {
    if (query.university && program.university_id !== query.university) return false;
    if (query.q && !program.raw_name.toLowerCase().includes(query.q)) return false;
    return true;
  }).length;

  return {
    generatedAt: now.toISOString(),
    query: { ...query, page },
    filterOptions: {
      universities: catalog.universities.map(university => ({ id: university.id, name: university.name })).sort((a, b) => a.name.localeCompare(b.name)),
      degrees: catalog.degrees.map(degree => ({ id: degree.id, name: degree.name })).sort((a, b) => a.name.localeCompare(b.name)),
      disciplines: catalog.curriculumDisciplines.map(discipline => ({ id: discipline.id, name: discipline.name })).sort((a, b) => a.name.localeCompare(b.name)),
    },
    summary: {
      universities: universities.length,
      programs: programs.length,
      curriculumDisciplines: curriculumDisciplines.length,
      deadlines: programs.reduce((total, program) => total + program.deadlines.length, 0),
      meritRecords: programs.reduce((total, program) => total + program.meritRecords.length, 0),
      unmappedPrograms,
      monitoredSources: registry.sources.filter(source => source.enabled).length,
      healthySources: sources.filter(source => source.enabled && source.latestRun && ['success', 'unchanged'].includes(source.latestRun.status)).length,
    },
    sources,
    universities: paginatedUniversities,
    curriculumDisciplines,
    programs,
    pagination: {
      page,
      pageSize: ADMISSIONS_PAGE_SIZE,
      total: universities.length,
      totalPages,
    },
  };
}

export function resolveAdmissionsDataDir(): string {
  const candidates = [
    process.env.RAAHNUMA_DATA_DIR,
    join(process.cwd(), 'data'),
    join(process.cwd(), '..', 'data'),
    join(process.cwd(), '..', '..', 'data'),
  ].filter((candidate): candidate is string => Boolean(candidate));
  for (const candidate of candidates) {
    const directory = resolve(candidate);
    if (existsSync(join(directory, 'source-registry.json')) && existsSync(join(directory, 'generated'))) return directory;
  }
  throw new Error('Generated admissions data is unavailable');
}

export async function getAdmissionsPayload(
  query: AdmissionsQuery = {},
  options: { dataDir?: string; now?: Date } = {}
): Promise<AdmissionsPayload> {
  const dataDir = options.dataDir ?? resolveAdmissionsDataDir();
  const catalog = await validateSources(dataDir);
  const registry = loadEffectiveSourceRegistry(join(dataDir, 'source-registry.json'), catalog.universitySources);
  return buildAdmissionsPayload(catalog, registry, query, options.now ?? new Date());
}
