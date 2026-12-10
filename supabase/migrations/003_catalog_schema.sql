-- 003_catalog_schema.sql
-- Admissions catalog schema for universities, curricula, program offerings, deadlines, and fees.
-- Compatible with Supabase Postgres and mirrors the local SQLite DB schema.

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Universities
CREATE TABLE IF NOT EXISTS universities (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  province VARCHAR(50) NOT NULL,
  sector VARCHAR(20) NOT NULL CHECK (sector IN ('public', 'private', 'semi_government', 'unknown')),
  website_url TEXT,
  website_source_url TEXT,
  website_last_verified TIMESTAMPTZ,
  hec_profile_url TEXT,
  hec_profile_last_verified TIMESTAMPTZ,
  admissions_url TEXT,
  prospectus_url TEXT,
  aliases TEXT[] DEFAULT '{}',
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_universities_province ON universities(province);
CREATE INDEX IF NOT EXISTS idx_universities_sector ON universities(sector);

-- 2. Curriculum Disciplines (HEC National Qualifications Framework)
CREATE TABLE IF NOT EXISTS curriculum_disciplines (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  revision_year INTEGER,
  degree_levels TEXT[] DEFAULT '{}',
  curriculum_url TEXT,
  draft BOOLEAN DEFAULT FALSE,
  aliases TEXT[] DEFAULT '{}',
  canonical_key VARCHAR(120),
  revision_history JSONB DEFAULT '[]',
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_curriculum_disciplines_name ON curriculum_disciplines(name);

-- 3. Curriculum Details (Extracted facts from official HEC curriculum documents)
CREATE TABLE IF NOT EXISTS curriculum_details (
  id VARCHAR(120) PRIMARY KEY,
  discipline_id VARCHAR(64) NOT NULL REFERENCES curriculum_disciplines(id) ON DELETE CASCADE,
  degree_level VARCHAR(50),
  duration_years NUMERIC(4, 1),
  semester_count INTEGER,
  total_credit_hours NUMERIC(5, 1),
  course_count INTEGER,
  academic_system VARCHAR(20) CHECK (academic_system IN ('semester', 'annual', 'trimester', 'unknown')),
  semesters JSONB DEFAULT '[]',
  extraction_status VARCHAR(20) NOT NULL CHECK (extraction_status IN ('extracted', 'not_stated', 'unsupported', 'failed')),
  counting_method TEXT,
  draft BOOLEAN DEFAULT FALSE,
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_curriculum_details_discipline ON curriculum_details(discipline_id);

-- 4. Program Offerings (Extracted from official university websites)
CREATE TABLE IF NOT EXISTS program_offerings (
  id VARCHAR(120) PRIMARY KEY,
  university_id VARCHAR(64) NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
  campus_id VARCHAR(64),
  degree_id VARCHAR(64),
  discipline_id VARCHAR(64) REFERENCES curriculum_disciplines(id) ON DELETE SET NULL,
  raw_program_name VARCHAR(255) NOT NULL,
  shift VARCHAR(20),
  admissions_status VARCHAR(20) NOT NULL DEFAULT 'unknown' CHECK (admissions_status IN ('open', 'closed', 'suspended', 'unknown')),
  recognition_status VARCHAR(20) DEFAULT 'unknown' CHECK (recognition_status IN ('recognized', 'restricted', 'unknown')),
  recognition_note TEXT,
  accreditation JSONB,
  official_program_url TEXT,
  credit_hours NUMERIC(5, 1),
  duration_years NUMERIC(4, 1),
  semester_count INTEGER,
  course_count INTEGER,
  academic_system VARCHAR(20),
  fees JSONB DEFAULT '[]',
  courses JSONB DEFAULT '[]',
  exam_components JSONB DEFAULT '[]',
  last_seen_on_official_site TIMESTAMPTZ,
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_program_offerings_uni ON program_offerings(university_id);
CREATE INDEX IF NOT EXISTS idx_program_offerings_disc ON program_offerings(discipline_id);
CREATE INDEX IF NOT EXISTS idx_program_offerings_status ON program_offerings(admissions_status);

-- 5. Application & Admission Deadlines
CREATE TABLE IF NOT EXISTS deadlines (
  id VARCHAR(120) PRIMARY KEY,
  program_id VARCHAR(120) NOT NULL REFERENCES program_offerings(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  date TIMESTAMPTZ NOT NULL,
  cycle_label VARCHAR(50),
  certainty VARCHAR(20) DEFAULT 'official',
  timezone VARCHAR(50) DEFAULT 'Asia/Karachi',
  derived_from TEXT,
  range_end TIMESTAMPTZ,
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deadlines_program ON deadlines(program_id);
CREATE INDEX IF NOT EXISTS idx_deadlines_date ON deadlines(date);

-- 6. Historical Merit Records (Parsed from official closing merit lists)
CREATE TABLE IF NOT EXISTS merit_records (
  id VARCHAR(120) PRIMARY KEY,
  program_id VARCHAR(120) NOT NULL REFERENCES program_offerings(id) ON DELETE CASCADE,
  cycle_label VARCHAR(50) NOT NULL,
  list_round VARCHAR(50) NOT NULL,
  seat_type VARCHAR(50) NOT NULL,
  closing_aggregate NUMERIC(6, 2) NOT NULL,
  scale_max NUMERIC(6, 2) NOT NULL DEFAULT 100,
  formula_ref TEXT,
  source_url TEXT NOT NULL,
  snapshot_ref VARCHAR(64) NOT NULL,
  trust JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merit_records_program ON merit_records(program_id);

-- 7. University Sources Registry
CREATE TABLE IF NOT EXISTS university_sources (
  id VARCHAR(120) PRIMARY KEY,
  university_id VARCHAR(64) REFERENCES universities(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  url TEXT NOT NULL,
  source_type VARCHAR(50) NOT NULL,
  enabled BOOLEAN DEFAULT TRUE,
  official BOOLEAN DEFAULT TRUE,
  schedule VARCHAR(20) DEFAULT 'weekly',
  content_type VARCHAR(20) DEFAULT 'html',
  allowed_hosts TEXT[] DEFAULT '{}',
  fetch_state JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security (RLS) on all catalog tables
ALTER TABLE universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum_disciplines ENABLE ROW LEVEL SECURITY;
ALTER TABLE curriculum_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE program_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE deadlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE merit_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE university_sources ENABLE ROW LEVEL SECURITY;

-- Public Read Policies (Allow everyone to browse admissions and degree facts)
CREATE POLICY "Public read universities" ON universities FOR SELECT USING (true);
CREATE POLICY "Public read curriculum_disciplines" ON curriculum_disciplines FOR SELECT USING (true);
CREATE POLICY "Public read curriculum_details" ON curriculum_details FOR SELECT USING (true);
CREATE POLICY "Public read program_offerings" ON program_offerings FOR SELECT USING (true);
CREATE POLICY "Public read deadlines" ON deadlines FOR SELECT USING (true);
CREATE POLICY "Public read merit_records" ON merit_records FOR SELECT USING (true);
CREATE POLICY "Public read university_sources" ON university_sources FOR SELECT USING (true);

-- Service Role Write Policies
CREATE POLICY "Service role write universities" ON universities FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write curriculum_disciplines" ON curriculum_disciplines FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write curriculum_details" ON curriculum_details FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write program_offerings" ON program_offerings FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write deadlines" ON deadlines FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write merit_records" ON merit_records FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service role write university_sources" ON university_sources FOR ALL USING (auth.role() = 'service_role');
