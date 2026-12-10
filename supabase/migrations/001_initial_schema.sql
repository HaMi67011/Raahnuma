-- Raahnuma Database Schema
-- Run this in Supabase SQL Editor or via Supabase CLI

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- User profiles table (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name VARCHAR(100),
  fsc_group VARCHAR(20) CHECK (fsc_group IN ('pre_engineering', 'ics', 'pre_medical', 'commerce', 'arts', 'other')),
  matric_year INTEGER CHECK (matric_year BETWEEN 2015 AND 2030),
  matric_marks INTEGER CHECK (matric_marks BETWEEN 0 AND 1100),
  matric_total INTEGER CHECK (matric_total BETWEEN 0 AND 1100),
  fsc_year INTEGER CHECK (fsc_year BETWEEN 2015 AND 2030),
  fsc_marks INTEGER CHECK (fsc_marks BETWEEN 0 AND 1100),
  fsc_total INTEGER CHECK (fsc_total BETWEEN 0 AND 1100),
  domicile VARCHAR(50),
  cnic VARCHAR(15),
  phone VARCHAR(20),
  city VARCHAR(50),
  preferred_language VARCHAR(2) DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
  marketing_consent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Enable RLS on user_profiles
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- RLS policies for user_profiles
CREATE POLICY "Users can view their own profile" ON user_profiles
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own profile" ON user_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile" ON user_profiles
  FOR UPDATE USING (auth.uid() = user_id);

-- Profiles table (for anonymous and authenticated sessions)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  device_id VARCHAR(64),
  locale VARCHAR(5) DEFAULT 'en',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own profiles" ON profiles
  FOR SELECT USING (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

CREATE POLICY "Users can insert their own profiles" ON profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

CREATE POLICY "Users can update their own profiles" ON profiles
  FOR UPDATE USING (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

-- Assessment sessions
CREATE TABLE IF NOT EXISTS assessment_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  device_id VARCHAR(64),
  mode VARCHAR(10) CHECK (mode IN ('explore', 'verify')),
  verify_career_id VARCHAR(50),
  status VARCHAR(20) CHECK (status IN ('in_progress', 'submitted', 'completed', 'failed')),
  engine_version VARCHAR(20),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE assessment_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own sessions" ON assessment_sessions
  FOR SELECT USING (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

CREATE POLICY "Users can insert their own sessions" ON assessment_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

CREATE POLICY "Users can update their own sessions" ON assessment_sessions
  FOR UPDATE USING (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

-- Answers
CREATE TABLE IF NOT EXISTS answers (
  session_id UUID PRIMARY KEY REFERENCES assessment_sessions(id) ON DELETE CASCADE,
  answers JSONB NOT NULL,
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE answers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own answers" ON answers
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM assessment_sessions
      WHERE id = answers.session_id
      AND (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL))
    )
  );

CREATE POLICY "Users can insert their own answers" ON answers
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM assessment_sessions
      WHERE id = answers.session_id
      AND (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL))
    )
  );

-- Engine results
CREATE TABLE IF NOT EXISTS engine_results (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
  engine_version VARCHAR(20) NOT NULL,
  ranked JSONB NOT NULL,
  top3 JSONB NOT NULL,
  shortlist JSONB NOT NULL,
  flags JSONB NOT NULL,
  disclaimers JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE engine_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own results" ON engine_results
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM assessment_sessions
      WHERE id = engine_results.session_id
      AND (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL))
    )
  );

CREATE POLICY "Users can insert their own results" ON engine_results
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM assessment_sessions
      WHERE id = engine_results.session_id
      AND (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL))
    )
  );

-- AI evaluations
CREATE TABLE IF NOT EXISTS ai_evaluations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
  provider VARCHAR(10) CHECK (provider IN ('gemini', 'groq')),
  model_id VARCHAR(50),
  prompt_version VARCHAR(20),
  input_hash VARCHAR(64),
  output JSONB,
  validation_status VARCHAR(10) CHECK (validation_status IN ('valid', 'invalid', 'retry', 'failed')),
  deviation_events JSONB,
  token_counts JSONB NOT NULL,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE ai_evaluations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own AI evaluations" ON ai_evaluations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM assessment_sessions
      WHERE id = ai_evaluations.session_id
      AND (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL))
    )
  );

-- AI usage (service role only for limiter counters)
CREATE TABLE IF NOT EXISTS ai_usage (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  scope VARCHAR(10) CHECK (scope IN ('user', 'ip', 'global')),
  scope_key VARCHAR(64) NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER DEFAULT 0,
  provider VARCHAR(10) CHECK (provider IN ('gemini', 'groq')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(scope, scope_key, window_start, provider)
);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;

-- Only service role can access ai_usage
CREATE POLICY "Service role only" ON ai_usage FOR ALL USING (auth.role() = 'service_role');

-- AI jobs queue
CREATE TABLE IF NOT EXISTS ai_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
  provider VARCHAR(10) CHECK (provider IN ('gemini', 'groq')),
  priority INTEGER DEFAULT 0,
  status VARCHAR(20) CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  attempts INTEGER DEFAULT 0,
  scheduled_for TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE ai_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role only" ON ai_jobs FOR ALL USING (auth.role() = 'service_role');

-- Error reports
CREATE TABLE IF NOT EXISTS error_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  device_id VARCHAR(64),
  entity_type VARCHAR(50),
  entity_id VARCHAR(64),
  field VARCHAR(50),
  message TEXT NOT NULL,
  status VARCHAR(10) CHECK (status IN ('open', 'triaged', 'fixed', 'wontfix')) DEFAULT 'open',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

ALTER TABLE error_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert error reports" ON error_reports
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Users can view their own error reports" ON error_reports
  FOR SELECT USING (auth.uid() = user_id OR (user_id IS NULL AND device_id IS NOT NULL));

-- Audit log
CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor VARCHAR(64) NOT NULL,
  action VARCHAR(50) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  changes JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role only" ON audit_log FOR ALL USING (auth.role() = 'service_role');

-- Heartbeat
CREATE TABLE IF NOT EXISTS heartbeat (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service VARCHAR(50) NOT NULL,
  status VARCHAR(10) CHECK (status IN ('healthy', 'degraded', 'down')),
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE heartbeat ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role only" ON heartbeat FOR ALL USING (auth.role() = 'service_role');

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_assessment_sessions_updated_at
  BEFORE UPDATE ON assessment_sessions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ai_jobs_updated_at
  BEFORE UPDATE ON ai_jobs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_device_id ON profiles(device_id);
CREATE INDEX IF NOT EXISTS idx_assessment_sessions_user_id ON assessment_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_assessment_sessions_device_id ON assessment_sessions(device_id);
CREATE INDEX IF NOT EXISTS idx_assessment_sessions_status ON assessment_sessions(status);
CREATE INDEX IF NOT EXISTS idx_engine_results_session_id ON engine_results(session_id);
CREATE INDEX IF NOT EXISTS idx_ai_evaluations_session_id ON ai_evaluations(session_id);
CREATE INDEX IF NOT EXISTS idx_ai_usage_scope_key ON ai_usage(scope, scope_key);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_status ON ai_jobs(status);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_session_id ON ai_jobs(session_id);
CREATE INDEX IF NOT EXISTS idx_error_reports_user_id ON error_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_error_reports_status ON error_reports(status);