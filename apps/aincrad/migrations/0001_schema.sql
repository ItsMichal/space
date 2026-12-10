-- Aincrad schema. The Worker applies migrations/*.sql in order on first request and records them in _migrations.

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Skill map. level 0..5; passes/cold_passes count independent passes since the last level change.
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  blurb TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 0,
  passes INTEGER NOT NULL DEFAULT 0,
  cold_passes INTEGER NOT NULL DEFAULT 0,
  interval_days REAL NOT NULL DEFAULT 1,
  ease REAL NOT NULL DEFAULT 2.5,
  due_at TEXT,
  last_at TEXT,
  self_rated INTEGER NOT NULL DEFAULT 0
);

-- Problem bank. kind: coding | design | behavioral | debug. data holds the kind-specific JSON (variant, files, rubric).
CREATE TABLE IF NOT EXISTS problems (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  skill TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  company TEXT,
  level TEXT,
  round TEXT,
  reported TEXT,
  source TEXT,
  patterns TEXT NOT NULL DEFAULT '[]',
  difficulty TEXT,
  confidence TEXT,
  summary TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  origin TEXT NOT NULL DEFAULT 'seed'
);
CREATE INDEX IF NOT EXISTS problems_kind ON problems(kind);
CREATE INDEX IF NOT EXISTS problems_company ON problems(company);

-- Spaced repetition per problem (SM-2 style).
CREATE TABLE IF NOT EXISTS srs (
  problem_id TEXT PRIMARY KEY,
  due_at TEXT NOT NULL,
  interval_days REAL NOT NULL DEFAULT 1,
  ease REAL NOT NULL DEFAULT 2.5,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_result TEXT,
  last_at TEXT
);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  careers TEXT,
  loop_md TEXT NOT NULL DEFAULT '',
  drills TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS comp (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  level TEXT NOT NULL,
  total INTEGER,
  base INTEGER,
  stock INTEGER,
  bonus INTEGER,
  source TEXT,
  as_of TEXT,
  notes TEXT NOT NULL DEFAULT ''
);

-- One row per practice session in any mode. result: pass | fail | partial | null (in progress).
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL,
  problem_id TEXT,
  skill TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  model TEXT,
  language TEXT,
  code TEXT,
  narration TEXT,
  log TEXT NOT NULL DEFAULT '[]',
  tests TEXT,
  hints INTEGER NOT NULL DEFAULT 0,
  cold INTEGER NOT NULL DEFAULT 0,
  result TEXT,
  score TEXT,
  feedback TEXT
);
CREATE INDEX IF NOT EXISTS attempts_problem ON attempts(problem_id);

-- Every model call, for the AI round log and the grader. planted is the hidden note when the assistant planted a bug.
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER,
  mode TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL DEFAULT '',
  planted TEXT,
  stop_reason TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_calls_attempt ON ai_calls(attempt_id);

CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  situation TEXT NOT NULL DEFAULT '',
  task TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  score TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pipeline (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  recruiter TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'lead',
  comp_range TEXT NOT NULL DEFAULT '',
  fit INTEGER,
  odds_target INTEGER,
  next_action TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'recruiter',
  channel TEXT NOT NULL DEFAULT '',
  last_contact TEXT,
  next_step TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company TEXT NOT NULL,
  pipeline_id INTEGER,
  round TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
