import type { CurriculumDiscipline, CurriculumDetail, ProgramOffering, University } from '@raahnuma/schema';
import { normalizeProgramName, stripDegreePrefix, validateSources, type PublishedCatalog } from '@raahnuma/pipeline';
import { resolveAdmissionsDataDir } from './admissions';
import {
  DEGREE_FIELDS,
  classifyDegreeField,
  getDegreeField,
  type DegreeFieldId,
} from './degree-fields';

export const DEGREE_CATALOG_PAGE_SIZE = 36;

export interface DegreeCatalogQuery {
  q?: string;
  field?: string;
  level?: string;
  page?: string | number;
}

export interface DegreeCatalogEntry extends CurriculumDiscipline {
  field_id: DegreeFieldId;
  field_name: string;
  detail_status: CurriculumDetail['extraction_status'] | 'not_attempted';
  has_verified_details: boolean;
  duration_years: number | null;
  semester_count: number | null;
  total_credit_hours: number | null;
  credits_per_semester: number | null;
  course_count: number | null;
  academic_system: CurriculumDetail['academic_system'] | null;
  offering_count: number;
  extracted_detail: CurriculumDetail | null;
}

export interface DegreeDetailOffering {
  offering: ProgramOffering;
  university: University;
}

export interface DegreeDetailsPayload {
  generatedAt: string;
  discipline: DegreeCatalogEntry;
  details: CurriculumDetail[];
  offerings: DegreeDetailOffering[];
  coverage: {
    verifiedUniversities: number;
    verifiedPrograms: number;
  };
}

export interface DegreeCatalogField {
  id: DegreeFieldId;
  name: string;
  description: string;
  count: number;
}

export interface DegreeCatalogPayload {
  generatedAt: string;
  query: {
    q: string;
    field: DegreeFieldId | '';
    level: string;
    page: number;
  };
  fields: DegreeCatalogField[];
  levels: string[];
  entries: DegreeCatalogEntry[];
  summary: {
    total: number;
    catalogTotal: number;
    fieldsRepresented: number;
    withExplicitLevels: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

function cleanFilter(value: string | undefined): string {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

function normalizeQuery(query: DegreeCatalogQuery) {
  const field = cleanFilter(query.field);
  const requestedPage = Number(query.page ?? 1);
  return {
    q: cleanFilter(query.q).toLowerCase(),
    field: DEGREE_FIELDS.some(item => item.id === field) ? field as DegreeFieldId : '' as DegreeFieldId | '',
    level: cleanFilter(query.level).toUpperCase(),
    page: Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1,
  };
}

export function buildDegreeCatalogEntries(catalog: PublishedCatalog): DegreeCatalogEntry[] {
  const offeringsByDiscipline = new Map<string, number>();
  for (const offering of catalog.programOfferings) {
    if (offering.discipline_id) {
      offeringsByDiscipline.set(
        offering.discipline_id,
        (offeringsByDiscipline.get(offering.discipline_id) ?? 0) + 1
      );
    }
  }

  return catalog.curriculumDisciplines
    .map(discipline => {
      const fieldId = classifyDegreeField(discipline.name);
      const details = catalog.curriculumDetails.filter(detail => detail.discipline_id === discipline.id);
      const extractedDetail = details.find(d => d.extraction_status === 'extracted') ?? details[0] ?? null;
      const verified = Boolean(extractedDetail && extractedDetail.extraction_status === 'extracted' && extractedDetail.trust.status === 'VERIFIED');

      const duration_years = extractedDetail?.duration_years ?? null;
      const semester_count = extractedDetail?.semester_count ?? null;
      const total_credit_hours = extractedDetail?.total_credit_hours ?? null;
      const course_count = extractedDetail?.course_count ?? null;
      const credits_per_semester = (total_credit_hours !== null && semester_count !== null && semester_count > 0)
        ? Math.round((total_credit_hours / semester_count) * 10) / 10
        : null;

      const offeringCount = offeringsByDiscipline.get(discipline.id) ?? 0;

      return {
        ...discipline,
        field_id: fieldId,
        field_name: getDegreeField(fieldId)?.name ?? 'Other HEC Disciplines',
        detail_status: verified ? 'extracted' as const : details[0]?.extraction_status ?? 'not_attempted' as const,
        has_verified_details: verified,
        duration_years,
        semester_count,
        total_credit_hours,
        credits_per_semester,
        course_count,
        academic_system: extractedDetail?.academic_system ?? null,
        offering_count: offeringCount,
        extracted_detail: extractedDetail,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function buildDegreeCatalogPayload(
  catalog: PublishedCatalog,
  inputQuery: DegreeCatalogQuery = {},
  now = new Date()
): DegreeCatalogPayload {
  const query = normalizeQuery(inputQuery);
  const allEntries = buildDegreeCatalogEntries(catalog);

  const fields = DEGREE_FIELDS.map(field => ({
    ...field,
    count: allEntries.filter(entry => entry.field_id === field.id).length,
  }));
  const levels = [...new Set(allEntries.flatMap(entry => entry.degree_levels))]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  const matchingEntries = allEntries.filter(entry => {
    if (query.field && entry.field_id !== query.field) return false;
    if (query.level && !entry.degree_levels.some(level => level.toUpperCase() === query.level)) return false;
    if (query.q) {
      const searchable = `${entry.name} ${(entry.aliases ?? []).join(' ')} ${entry.field_name} ${entry.degree_levels.join(' ')}`.toLowerCase();
      if (!searchable.includes(query.q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(matchingEntries.length / DEGREE_CATALOG_PAGE_SIZE));
  const page = Math.min(query.page, totalPages);
  const entries = matchingEntries.slice(
    (page - 1) * DEGREE_CATALOG_PAGE_SIZE,
    page * DEGREE_CATALOG_PAGE_SIZE
  );

  return {
    generatedAt: now.toISOString(),
    query: { ...query, page },
    fields,
    levels,
    entries,
    summary: {
      total: matchingEntries.length,
      catalogTotal: allEntries.length,
      fieldsRepresented: new Set(matchingEntries.map(entry => entry.field_id)).size,
      withExplicitLevels: matchingEntries.filter(entry => entry.degree_levels.length > 0).length,
    },
    pagination: {
      page,
      pageSize: DEGREE_CATALOG_PAGE_SIZE,
      total: matchingEntries.length,
      totalPages,
    },
  };
}

export function buildDegreeDetailsPayload(
  catalog: PublishedCatalog,
  id: string,
  now = new Date()
): DegreeDetailsPayload | null {
  const entries = buildDegreeCatalogEntries(catalog);
  let discipline = entries.find(entry => entry.id === id);
  if (!discipline) {
    const matchedDegree = catalog.degrees.find(d => d.id === id);
    if (matchedDegree) {
      const disciplineId = (matchedDegree as unknown as { discipline_id?: string }).discipline_id;
      if (disciplineId) {
        discipline = entries.find(entry => entry.id === disciplineId);
      }
      if (!discipline) {
        const normName = normalizeProgramName(stripDegreePrefix(matchedDegree.name));
        discipline = entries.find(entry => normalizeProgramName(stripDegreePrefix(entry.name)) === normName);
      }
    }
  }
  if (!discipline) return null;
  const universitiesById = new Map(catalog.universities.map(university => [university.id, university]));
  const aliases = new Set([discipline.name, ...(discipline.aliases ?? [])]
    .map(alias => normalizeProgramName(stripDegreePrefix(alias))));
  const offerings: DegreeDetailOffering[] = [];
  for (const offering of catalog.programOfferings) {
    const university = universitiesById.get(offering.university_id);
    const normalizedProgram = normalizeProgramName(stripDegreePrefix(offering.raw_program_name));
    const matchesDiscipline = offering.discipline_id === id
      || (!offering.discipline_id && aliases.has(normalizedProgram));
    if (!university || !matchesDiscipline || offering.trust.status !== 'VERIFIED') continue;
    offerings.push({ offering, university });
  }
  offerings.sort((left, right) => left.university.name.localeCompare(right.university.name)
    || left.offering.raw_program_name.localeCompare(right.offering.raw_program_name));
  const details = catalog.curriculumDetails
    .filter(detail => detail.discipline_id === id)
    .sort((left, right) => (left.degree_level ?? '').localeCompare(right.degree_level ?? '')
      || left.extraction_status.localeCompare(right.extraction_status));
  return {
    generatedAt: now.toISOString(),
    discipline,
    details,
    offerings,
    coverage: {
      verifiedUniversities: new Set(offerings.map(item => item.university.id)).size,
      verifiedPrograms: offerings.length,
    },
  };
}

export async function getDegreeById(
  id: string,
  options: { dataDir?: string; now?: Date } = {}
): Promise<DegreeDetailsPayload | null> {
  const dataDir = options.dataDir ?? resolveAdmissionsDataDir();
  const catalog = await validateSources(dataDir);
  return buildDegreeDetailsPayload(catalog, id, options.now ?? new Date());
}

export async function getDegreeDetails(
  id: string,
  options: { dataDir?: string; now?: Date } = {}
): Promise<DegreeDetailsPayload | null> {
  return getDegreeById(id, options);
}

export async function getDegreeCatalogEntries(
  options: { dataDir?: string } = {}
): Promise<DegreeCatalogEntry[]> {
  const dataDir = options.dataDir ?? resolveAdmissionsDataDir();
  const catalog = await validateSources(dataDir);
  return buildDegreeCatalogEntries(catalog);
}

export async function getDegreeCatalogPayload(
  query: DegreeCatalogQuery = {},
  options: { dataDir?: string; now?: Date } = {}
): Promise<DegreeCatalogPayload> {
  const dataDir = options.dataDir ?? resolveAdmissionsDataDir();
  const catalog = await validateSources(dataDir);
  return buildDegreeCatalogPayload(catalog, query, options.now ?? new Date());
}
