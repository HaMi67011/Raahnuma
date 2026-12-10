import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  CurriculumDetail,
  CurriculumDiscipline,
  Deadline,
  MeritRecord,
  ProgramOffering,
  University,
  UniversityWebsiteRecord,
} from "@raahnuma/schema";
import type { PublishedCatalog } from "./types";

let localDbInstance: DatabaseSync | null = null;

export function resolveDatabasePath(customPath?: string): string {
  if (customPath) return resolve(customPath);
  if (process.env.RAAHNUMA_DB_PATH) return resolve(process.env.RAAHNUMA_DB_PATH);

  const candidates = [
    join(process.cwd(), "data", "raahnuma.db"),
    join(process.cwd(), "..", "data", "raahnuma.db"),
    join(process.cwd(), "..", "..", "data", "raahnuma.db"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) || existsSync(dirname(candidate))) {
      return resolve(candidate);
    }
  }
  return resolve(process.cwd(), "data", "raahnuma.db");
}

export function getLocalDatabase(dbPath?: string): DatabaseSync {
  if (!dbPath && localDbInstance) return localDbInstance;
  const path = resolveDatabasePath(dbPath);
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const db = new DatabaseSync(path);
  initDatabaseSchema(db);
  if (!dbPath) localDbInstance = db;
  return db;
}

export function initDatabaseSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS universities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_ur TEXT,
      city TEXT NOT NULL,
      province TEXT NOT NULL,
      sector TEXT NOT NULL,
      hec_recognized INTEGER DEFAULT 1,
      recognition_notes TEXT,
      validity_date TEXT,
      website_url TEXT,
      admissions_url TEXT,
      hec_profile_url TEXT,
      website_source_url TEXT,
      logo_url TEXT,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uni_province ON universities(province);
    CREATE INDEX IF NOT EXISTS idx_uni_sector ON universities(sector);

    CREATE TABLE IF NOT EXISTS curriculum_disciplines (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      revision_year INTEGER,
      degree_levels_json TEXT,
      curriculum_url TEXT,
      draft INTEGER DEFAULT 0,
      aliases_json TEXT,
      canonical_key TEXT,
      revision_history_json TEXT,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_disc_name ON curriculum_disciplines(name);

    CREATE TABLE IF NOT EXISTS curriculum_details (
      id TEXT PRIMARY KEY,
      discipline_id TEXT NOT NULL,
      degree_level TEXT,
      duration_years REAL,
      semester_count INTEGER,
      total_credit_hours REAL,
      course_count INTEGER,
      academic_system TEXT,
      semesters_json TEXT,
      extraction_status TEXT NOT NULL,
      counting_method TEXT,
      draft INTEGER DEFAULT 0,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_detail_disc ON curriculum_details(discipline_id);

    CREATE TABLE IF NOT EXISTS program_offerings (
      id TEXT PRIMARY KEY,
      university_id TEXT NOT NULL,
      campus_id TEXT,
      degree_id TEXT,
      discipline_id TEXT,
      raw_program_name TEXT NOT NULL,
      shift TEXT,
      admissions_status TEXT NOT NULL,
      recognition_status TEXT,
      recognition_note TEXT,
      accreditation_json TEXT,
      official_program_url TEXT,
      credit_hours REAL,
      duration_years REAL,
      semester_count INTEGER,
      course_count INTEGER,
      academic_system TEXT,
      fees_json TEXT,
      courses_json TEXT,
      exam_components_json TEXT,
      last_seen_on_official_site TEXT,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_offering_uni ON program_offerings(university_id);
    CREATE INDEX IF NOT EXISTS idx_offering_disc ON program_offerings(discipline_id);
    CREATE INDEX IF NOT EXISTS idx_offering_status ON program_offerings(admissions_status);

    CREATE TABLE IF NOT EXISTS deadlines (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL,
      type TEXT NOT NULL,
      date TEXT NOT NULL,
      cycle_label TEXT,
      certainty TEXT,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_deadline_prog ON deadlines(program_id);
    CREATE INDEX IF NOT EXISTS idx_deadline_date ON deadlines(date);

    CREATE TABLE IF NOT EXISTS merit_records (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL,
      cycle_label TEXT NOT NULL,
      list_round TEXT NOT NULL,
      seat_type TEXT NOT NULL,
      closing_aggregate REAL NOT NULL,
      scale_max REAL DEFAULT 100,
      formula_ref TEXT,
      source_url TEXT NOT NULL,
      snapshot_ref TEXT NOT NULL,
      trust_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_merit_prog ON merit_records(program_id);

    CREATE TABLE IF NOT EXISTS university_website_records (
      university_id TEXT PRIMARY KEY,
      university_name TEXT NOT NULL,
      city TEXT NOT NULL,
      province TEXT NOT NULL,
      sector TEXT NOT NULL,
      hec_profile_url TEXT,
      hec_website_url TEXT,
      resolved_website_url TEXT,
      allowed_hosts_json TEXT NOT NULL,
      discovered_urls_json TEXT NOT NULL,
      scrape_schedule TEXT NOT NULL DEFAULT 'yearly',
      last_scraped_at TEXT,
      next_refresh_at TEXT,
      scrape_status TEXT NOT NULL,
      http_status INTEGER,
      error TEXT,
      extracted_summary_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uni_web_status ON university_website_records(scrape_status);
    CREATE INDEX IF NOT EXISTS idx_uni_web_next_refresh ON university_website_records(next_refresh_at);
  `);
}

export function syncCatalogToLocalDb(catalog: PublishedCatalog, dbPath?: string): {
  universities: number;
  disciplines: number;
  details: number;
  offerings: number;
  deadlines: number;
  meritRecords: number;
} {
  const db = getLocalDatabase(dbPath);

  // Universities
  const insertUni = db.prepare(`
    INSERT OR REPLACE INTO universities (
      id, name, name_ur, city, province, sector, hec_recognized,
      recognition_notes, validity_date, website_url, admissions_url,
      hec_profile_url, website_source_url, logo_url, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Disciplines
  const insertDisc = db.prepare(`
    INSERT OR REPLACE INTO curriculum_disciplines (
      id, name, revision_year, degree_levels_json, curriculum_url, draft,
      aliases_json, canonical_key, revision_history_json, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Curriculum Details
  const insertDetail = db.prepare(`
    INSERT OR REPLACE INTO curriculum_details (
      id, discipline_id, degree_level, duration_years, semester_count,
      total_credit_hours, course_count, academic_system, semesters_json,
      extraction_status, counting_method, draft, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Program Offerings
  const insertOffering = db.prepare(`
    INSERT OR REPLACE INTO program_offerings (
      id, university_id, campus_id, degree_id, discipline_id, raw_program_name,
      shift, admissions_status, recognition_status, recognition_note,
      accreditation_json, official_program_url, credit_hours, duration_years,
      semester_count, course_count, academic_system, fees_json, courses_json,
      exam_components_json, last_seen_on_official_site, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Deadlines
  const insertDeadline = db.prepare(`
    INSERT OR REPLACE INTO deadlines (
      id, program_id, type, date, cycle_label, certainty, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // Merit Records
  const insertMerit = db.prepare(`
    INSERT OR REPLACE INTO merit_records (
      id, program_id, cycle_label, list_round, seat_type, closing_aggregate,
      scale_max, formula_ref, source_url, snapshot_ref, trust_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN TRANSACTION;");
  try {
    for (const u of catalog.universities) {
      insertUni.run(
        u.id,
        u.name,
        u.name_ur ?? null,
        u.city,
        u.province,
        u.sector,
        u.hec_recognized ? 1 : 0,
        u.recognition_notes ?? null,
        u.validity_date ?? null,
        u.website_url ?? null,
        u.admissions_url ?? null,
        u.hec_profile_url ?? null,
        u.website_source_url ?? null,
        u.logo_url ?? null,
        JSON.stringify(u.trust)
      );
    }

    for (const d of catalog.curriculumDisciplines) {
      insertDisc.run(
        d.id,
        d.name,
        d.revision_year ?? null,
        JSON.stringify(d.degree_levels ?? []),
        d.curriculum_url ?? null,
        d.draft ? 1 : 0,
        JSON.stringify(d.aliases ?? []),
        d.canonical_key ?? null,
        JSON.stringify(d.revision_history ?? []),
        JSON.stringify(d.trust)
      );
    }

    for (const det of catalog.curriculumDetails) {
      insertDetail.run(
        det.id,
        det.discipline_id,
        det.degree_level ?? null,
        det.duration_years ?? null,
        det.semester_count ?? null,
        det.total_credit_hours ?? null,
        det.course_count ?? null,
        det.academic_system ?? null,
        JSON.stringify(det.semesters ?? []),
        det.extraction_status,
        det.counting_method ?? null,
        det.draft ? 1 : 0,
        JSON.stringify(det.trust)
      );
    }

    for (const o of catalog.programOfferings) {
      insertOffering.run(
        o.id,
        o.university_id,
        o.campus_id ?? null,
        o.degree_id ?? null,
        o.discipline_id ?? null,
        o.raw_program_name,
        o.shift ?? null,
        o.admissions_status,
        o.recognition_status ?? null,
        o.recognition_note ?? null,
        o.accreditation ? JSON.stringify(o.accreditation) : null,
        o.official_program_url ?? null,
        o.credit_hours ?? null,
        o.duration_years ?? null,
        o.semester_count ?? null,
        o.course_count ?? null,
        o.academic_system ?? null,
        JSON.stringify(o.fees ?? []),
        JSON.stringify(o.courses ?? []),
        JSON.stringify(o.exam_components ?? []),
        o.last_seen_on_official_site ?? null,
        JSON.stringify(o.trust)
      );
    }

    for (const dl of catalog.deadlines) {
      insertDeadline.run(
        dl.id ?? `${dl.program_id}|${dl.type}|${dl.date}`,
        dl.program_id,
        dl.type,
        dl.date,
        dl.cycle_label ?? null,
        dl.certainty ?? "official",
        JSON.stringify(dl.trust)
      );
    }

    for (const m of catalog.meritRecords) {
      insertMerit.run(
        m.id ?? `${m.program_id}|${m.cycle_label}|${m.list_round}|${m.seat_type}`,
        m.program_id,
        m.cycle_label,
        m.list_round,
        m.seat_type,
        m.closing_aggregate,
        m.scale_max ?? 100,
        m.formula_ref ?? null,
        m.source_url ?? null,
        m.snapshot_ref ?? null,
        JSON.stringify(m.trust)
      );
    }

    db.exec("COMMIT;");
  } catch (error) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // Ignore rollback failure if transaction wasn't active
    }
    throw error;
  }

  return {
    universities: catalog.universities.length,
    disciplines: catalog.curriculumDisciplines.length,
    details: catalog.curriculumDetails.length,
    offerings: catalog.programOfferings.length,
    deadlines: catalog.deadlines.length,
    meritRecords: catalog.meritRecords.length,
  };
}

export function loadCatalogFromLocalDb(dbPath?: string): PublishedCatalog | null {
  const path = resolveDatabasePath(dbPath);
  if (!existsSync(path)) return null;

  try {
    const db = getLocalDatabase(path);
    const uniRows = db.prepare("SELECT * FROM universities").all() as Array<Record<string, unknown>>;
    if (uniRows.length === 0) return null;

    const universities: University[] = uniRows.map(row => ({
      id: String(row.id),
      name: String(row.name),
      name_ur: row.name_ur ? String(row.name_ur) : null,
      city: String(row.city),
      province: row.province as University["province"],
      sector: row.sector as University["sector"],
      hec_recognized: Boolean(row.hec_recognized),
      recognition_notes: row.recognition_notes ? String(row.recognition_notes) : null,
      validity_date: row.validity_date ? String(row.validity_date) : null,
      website_url: row.website_url ? String(row.website_url) : null,
      admissions_url: row.admissions_url ? String(row.admissions_url) : null,
      hec_profile_url: row.hec_profile_url ? String(row.hec_profile_url) : null,
      website_source_url: row.website_source_url ? String(row.website_source_url) : null,
      logo_url: row.logo_url ? String(row.logo_url) : null,
      trust: JSON.parse(String(row.trust_json)),
    }));

    const discRows = db.prepare("SELECT * FROM curriculum_disciplines").all() as Array<Record<string, unknown>>;
    const curriculumDisciplines: CurriculumDiscipline[] = discRows.map(row => ({
      id: String(row.id),
      name: String(row.name),
      revision_year: row.revision_year ? Number(row.revision_year) : null,
      degree_levels: row.degree_levels_json ? JSON.parse(String(row.degree_levels_json)) : [],
      curriculum_url: row.curriculum_url ? String(row.curriculum_url) : null,
      draft: Boolean(row.draft),
      aliases: row.aliases_json ? JSON.parse(String(row.aliases_json)) : [],
      canonical_key: row.canonical_key ? String(row.canonical_key) : undefined,
      revision_history: row.revision_history_json ? JSON.parse(String(row.revision_history_json)) : [],
      trust: JSON.parse(String(row.trust_json)),
    }));

    const detRows = db.prepare("SELECT * FROM curriculum_details").all() as Array<Record<string, unknown>>;
    const curriculumDetails: CurriculumDetail[] = detRows.map(row => ({
      id: String(row.id),
      discipline_id: String(row.discipline_id),
      degree_level: row.degree_level ? String(row.degree_level) : null,
      duration_years: row.duration_years !== null ? Number(row.duration_years) : null,
      semester_count: row.semester_count !== null ? Number(row.semester_count) : null,
      total_credit_hours: row.total_credit_hours !== null ? Number(row.total_credit_hours) : null,
      course_count: row.course_count !== null ? Number(row.course_count) : null,
      academic_system: (row.academic_system ? String(row.academic_system) : "unknown") as CurriculumDetail["academic_system"],
      semesters: row.semesters_json ? JSON.parse(String(row.semesters_json)) : [],
      extraction_status: String(row.extraction_status) as CurriculumDetail["extraction_status"],
      counting_method: row.counting_method ? String(row.counting_method) : null,
      draft: Boolean(row.draft),
      trust: JSON.parse(String(row.trust_json)),
    }));

    const offRows = db.prepare("SELECT * FROM program_offerings").all() as Array<Record<string, unknown>>;
    const programOfferings: ProgramOffering[] = offRows.map(row => ({
      id: String(row.id),
      university_id: String(row.university_id),
      campus_id: row.campus_id ? String(row.campus_id) : null,
      degree_id: row.degree_id ? String(row.degree_id) : null,
      discipline_id: row.discipline_id ? String(row.discipline_id) : null,
      raw_program_name: String(row.raw_program_name),
      shift: (row.shift ? String(row.shift) : null) as ProgramOffering["shift"],
      admissions_status: String(row.admissions_status) as ProgramOffering["admissions_status"],
      recognition_status: (row.recognition_status ? String(row.recognition_status) : "unknown") as ProgramOffering["recognition_status"],
      recognition_note: row.recognition_note ? String(row.recognition_note) : null,
      accreditation: row.accreditation_json ? JSON.parse(String(row.accreditation_json)) : null,
      official_program_url: row.official_program_url ? String(row.official_program_url) : null,
      credit_hours: row.credit_hours !== null ? Number(row.credit_hours) : null,
      duration_years: row.duration_years !== null ? Number(row.duration_years) : null,
      semester_count: row.semester_count !== null ? Number(row.semester_count) : null,
      course_count: row.course_count !== null ? Number(row.course_count) : null,
      academic_system: (row.academic_system ? String(row.academic_system) : null) as ProgramOffering["academic_system"],
      courses: row.courses_json ? JSON.parse(String(row.courses_json)) : [],
      fees: row.fees_json ? JSON.parse(String(row.fees_json)) : [],
      exam_components: row.exam_components_json ? JSON.parse(String(row.exam_components_json)) : [],
      last_seen_on_official_site: row.last_seen_on_official_site ? String(row.last_seen_on_official_site) : null,
      trust: JSON.parse(String(row.trust_json)),
    }));

    const dlRows = db.prepare("SELECT * FROM deadlines").all() as Array<Record<string, unknown>>;
    const deadlines: Deadline[] = dlRows.map(row => ({
      id: String(row.id),
      program_id: String(row.program_id),
      type: String(row.type) as Deadline["type"],
      date: String(row.date),
      cycle_label: row.cycle_label ? String(row.cycle_label) : undefined,
      certainty: (row.certainty ? String(row.certainty) : "official") as Deadline["certainty"],
      timezone: "Asia/Karachi",
      derived_from: null,
      range_end: null,
      trust: JSON.parse(String(row.trust_json)),
    }));

    const mrRows = db.prepare("SELECT * FROM merit_records").all() as Array<Record<string, unknown>>;
    const meritRecords: MeritRecord[] = mrRows.map(row => ({
      id: String(row.id),
      program_id: String(row.program_id),
      cycle_label: String(row.cycle_label),
      list_round: String(row.list_round),
      seat_type: String(row.seat_type),
      closing_aggregate: Number(row.closing_aggregate),
      scale_max: Number(row.scale_max ?? 100),
      formula_ref: row.formula_ref ? String(row.formula_ref) : null,
      source_url: row.source_url ? String(row.source_url) : null,
      snapshot_ref: row.snapshot_ref ? String(row.snapshot_ref) : null,
      trust: JSON.parse(String(row.trust_json)),
    }));

    return {
      universities,
      curriculumDisciplines,
      curriculumDetails,
      degrees: [],
      programOfferings,
      deadlines,
      meritRecords,
      sourceRuns: [],
      unmappedPrograms: [],
      universitySources: { version: 1, updated_at: new Date().toISOString(), sources: [] },
    };
  } catch (error) {
    console.error("Failed to load catalog from local SQLite DB:", error);
    return null;
  }
}

export async function syncCatalogToSupabase(
  catalog: PublishedCatalog,
  options: { supabaseUrl?: string; supabaseKey?: string } = {}
): Promise<{
  synced: boolean;
  universities: number;
  disciplines: number;
  details: number;
  offerings: number;
  deadlines: number;
  meritRecords: number;
  errors: string[];
}> {
  const url = options.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = options.supabaseKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return {
      synced: false,
      universities: 0,
      disciplines: 0,
      details: 0,
      offerings: 0,
      deadlines: 0,
      meritRecords: 0,
      errors: ["Supabase URL or SUPABASE_SERVICE_ROLE_KEY is not configured"],
    };
  }

  const supabase: SupabaseClient = createClient(url, key);
  const errors: string[] = [];

  // Helper for batch upserts
  async function upsertBatch<T extends Record<string, unknown>>(
    table: string,
    records: T[],
    idCol = "id"
  ): Promise<number> {
    if (records.length === 0) return 0;
    const batchSize = 100;
    let count = 0;
    for (let i = 0; i < records.length; i += batchSize) {
      const slice = records.slice(i, i + batchSize);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await supabase.from(table).upsert(slice as any, { onConflict: idCol });
      if (error) {
        errors.push(`Supabase ${table}: ${error.message}`);
        break;
      }
      count += slice.length;
    }
    return count;
  }

  const uniPayload = catalog.universities.map(u => ({
    id: u.id,
    name: u.name,
    name_ur: u.name_ur ?? null,
    city: u.city,
    province: u.province,
    sector: u.sector,
    hec_recognized: u.hec_recognized ?? true,
    recognition_notes: u.recognition_notes ?? null,
    validity_date: u.validity_date ?? null,
    website_url: u.website_url ?? null,
    admissions_url: u.admissions_url ?? null,
    hec_profile_url: u.hec_profile_url ?? null,
    website_source_url: u.website_source_url ?? null,
    logo_url: u.logo_url ?? null,
    trust: u.trust,
  }));

  const discPayload = catalog.curriculumDisciplines.map(d => ({
    id: d.id,
    name: d.name,
    revision_year: d.revision_year,
    degree_levels: d.degree_levels ?? [],
    curriculum_url: d.curriculum_url,
    draft: d.draft ?? false,
    aliases: d.aliases ?? [],
    canonical_key: d.canonical_key,
    revision_history: d.revision_history ?? [],
    trust: d.trust,
  }));

  const detailPayload = catalog.curriculumDetails.map(det => ({
    id: det.id,
    discipline_id: det.discipline_id,
    degree_level: det.degree_level,
    duration_years: det.duration_years,
    semester_count: det.semester_count,
    total_credit_hours: det.total_credit_hours,
    course_count: det.course_count,
    academic_system: det.academic_system,
    semesters: det.semesters ?? [],
    extraction_status: det.extraction_status,
    counting_method: det.counting_method,
    draft: det.draft ?? false,
    trust: det.trust,
  }));

  const offeringPayload = catalog.programOfferings.map(o => ({
    id: o.id,
    university_id: o.university_id,
    campus_id: o.campus_id ?? null,
    degree_id: o.degree_id ?? null,
    discipline_id: o.discipline_id ?? null,
    raw_program_name: o.raw_program_name,
    shift: o.shift ?? null,
    admissions_status: o.admissions_status,
    recognition_status: o.recognition_status ?? "unknown",
    recognition_note: o.recognition_note ?? null,
    accreditation: o.accreditation ?? null,
    official_program_url: o.official_program_url ?? null,
    credit_hours: o.credit_hours ?? null,
    duration_years: o.duration_years ?? null,
    semester_count: o.semester_count ?? null,
    course_count: o.course_count ?? null,
    academic_system: o.academic_system ?? null,
    fees: o.fees ?? [],
    courses: o.courses ?? [],
    exam_components: o.exam_components ?? [],
    last_seen_on_official_site: o.last_seen_on_official_site ?? null,
    trust: o.trust,
  }));

  const deadlinePayload = catalog.deadlines.map(dl => ({
    id: dl.id ?? `${dl.program_id}|${dl.type}|${dl.date}`,
    program_id: dl.program_id,
    type: dl.type,
    date: dl.date,
    cycle_label: dl.cycle_label ?? null,
    certainty: dl.certainty ?? "official",
    timezone: dl.timezone ?? "Asia/Karachi",
    derived_from: dl.derived_from ?? null,
    range_end: dl.range_end ?? null,
    trust: dl.trust,
  }));

  const meritPayload = catalog.meritRecords.map(m => ({
    id: m.id,
    program_id: m.program_id,
    cycle_label: m.cycle_label,
    list_round: m.list_round,
    seat_type: m.seat_type,
    closing_aggregate: m.closing_aggregate,
    scale_max: m.scale_max ?? 100,
    formula_ref: m.formula_ref,
    source_url: m.source_url,
    snapshot_ref: m.snapshot_ref,
    trust: m.trust,
  }));

  const universities = await upsertBatch("universities", uniPayload);
  const disciplines = await upsertBatch("curriculum_disciplines", discPayload);
  const details = await upsertBatch("curriculum_details", detailPayload);
  const offerings = await upsertBatch("program_offerings", offeringPayload);
  const deadlines = await upsertBatch("deadlines", deadlinePayload);
  const meritRecords = await upsertBatch("merit_records", meritPayload);

  return {
    synced: errors.length === 0,
    universities,
    disciplines,
    details,
    offerings,
    deadlines,
    meritRecords,
    errors,
  };
}

export function syncUniversityWebsiteRecordsToLocalDb(
  records: UniversityWebsiteRecord[],
  dbPath?: string
): number {
  const db = getLocalDatabase(dbPath);
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO university_website_records (
      university_id, university_name, city, province, sector,
      hec_profile_url, hec_website_url, resolved_website_url,
      allowed_hosts_json, discovered_urls_json, scrape_schedule,
      last_scraped_at, next_refresh_at, scrape_status,
      http_status, error, extracted_summary_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN TRANSACTION");
  try {
    db.exec("DELETE FROM university_website_records");
    for (const r of records) {
      stmt.run(
        r.university_id,
        r.university_name,
        r.city,
        r.province,
        r.sector,
        r.hec_profile_url ?? null,
        r.hec_website_url ?? null,
        r.resolved_website_url ?? null,
        JSON.stringify(r.allowed_hosts ?? []),
        JSON.stringify(r.discovered_urls),
        r.scrape_schedule ?? "yearly",
        r.last_scraped_at ?? null,
        r.next_refresh_at ?? null,
        r.scrape_status,
        r.http_status ?? null,
        r.error ?? null,
        JSON.stringify(r.extracted_summary)
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return records.length;
}

export function loadUniversityWebsiteRecordsFromLocalDb(dbPath?: string): UniversityWebsiteRecord[] {
  const db = getLocalDatabase(dbPath);
  const rows = db.prepare("SELECT * FROM university_website_records ORDER BY university_name ASC").all() as Record<string, unknown>[];
  return rows.map(row => ({
    university_id: String(row.university_id),
    university_name: String(row.university_name),
    city: String(row.city),
    province: String(row.province),
    sector: row.sector === "private" ? "private" : "public",
    hec_profile_url: row.hec_profile_url ? String(row.hec_profile_url) : null,
    hec_website_url: row.hec_website_url ? String(row.hec_website_url) : null,
    resolved_website_url: row.resolved_website_url ? String(row.resolved_website_url) : null,
    allowed_hosts: JSON.parse(String(row.allowed_hosts_json || "[]")),
    discovered_urls: JSON.parse(String(row.discovered_urls_json || "{}")),
    scrape_schedule: (row.scrape_schedule === "daily" || row.scrape_schedule === "weekly" || row.scrape_schedule === "yearly")
      ? row.scrape_schedule
      : "yearly",
    last_scraped_at: row.last_scraped_at ? String(row.last_scraped_at) : null,
    next_refresh_at: row.next_refresh_at ? String(row.next_refresh_at) : null,
    scrape_status: (row.scrape_status as UniversityWebsiteRecord["scrape_status"]) ?? "pending",
    http_status: typeof row.http_status === "number" ? row.http_status : null,
    error: row.error ? String(row.error) : null,
    extracted_summary: JSON.parse(String(row.extracted_summary_json || "{}")),
  }));
}
