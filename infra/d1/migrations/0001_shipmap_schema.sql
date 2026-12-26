PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'metadata_only')),
  core_focus_json TEXT NOT NULL,
  primary_stack_json TEXT NOT NULL,
  builds_on_tracks_json TEXT NOT NULL DEFAULT '[]',
  planned_projects_json TEXT NOT NULL DEFAULT '[]',
  license TEXT NOT NULL DEFAULT 'CC-BY-4.0',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('foundation', 'intermediate', 'advanced')),
  stage TEXT NOT NULL DEFAULT 'intermediate' CHECK (stage IN ('beginner', 'intermediate', 'advanced')),
  estimated_hours INTEGER NOT NULL CHECK (estimated_hours > 0),
  runtime_tier TEXT NOT NULL CHECK (runtime_tier IN ('wasm', 'cloud_sandbox', 'local_cli')),
  stack_json TEXT NOT NULL,
  builds_on_json TEXT NOT NULL DEFAULT '[]',
  first_pass TEXT NOT NULL,
  final_capstone TEXT NOT NULL,
  read_and_investigate_json TEXT NOT NULL,
  overview_md TEXT NOT NULL,
  plain_english_summary TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL DEFAULT 'CC-BY-4.0',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  order_num INTEGER NOT NULL CHECK (order_num >= 1),
  stage TEXT NOT NULL DEFAULT 'intermediate' CHECK (stage IN ('beginner', 'intermediate', 'advanced')),
  estimated_minutes INTEGER NOT NULL CHECK (estimated_minutes > 0),
  runtime_tier TEXT NOT NULL CHECK (runtime_tier IN ('wasm', 'cloud_sandbox', 'local_cli')),
  concepts_json TEXT NOT NULL,
  try_first_json TEXT NOT NULL,
  scope_guardrails_json TEXT NOT NULL,
  verification_spec_json TEXT NOT NULL,
  starter_files_json TEXT NOT NULL,
  test_files_json TEXT NOT NULL,
  prompt_md TEXT NOT NULL,
  layman_steps_json TEXT NOT NULL DEFAULT '[]',
  license TEXT NOT NULL DEFAULT 'CC-BY-4.0',
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, slug),
  UNIQUE (project_id, order_num)
);

CREATE TABLE IF NOT EXISTS concepts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  definition TEXT NOT NULL,
  layman_steps_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL,
  sources_json TEXT NOT NULL,
  quiz_json TEXT NOT NULL,
  license TEXT NOT NULL DEFAULT 'CC-BY-4.0',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('book', 'rfc', 'official_doc', 'paper', 'codebase')),
  title TEXT NOT NULL,
  authors_json TEXT NOT NULL,
  year INTEGER NOT NULL,
  isbn TEXT,
  publisher TEXT,
  url TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_users (
  sub TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  picture TEXT,
  role TEXT NOT NULL DEFAULT 'learner' CHECK (role IN ('learner', 'admin')),
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_workspaces (
  user_sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL,
  files_json TEXT NOT NULL,
  active_file_path TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_sub, exercise_id)
);

CREATE TABLE IF NOT EXISTS user_snapshots (
  id TEXT PRIMARY KEY,
  user_sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL,
  name TEXT NOT NULL,
  files_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_notes (
  user_sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  markdown TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_sub, exercise_id)
);

CREATE TABLE IF NOT EXISTS user_fsrs_cards (
  user_sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  quiz_item_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'learning', 'review', 'relearning')),
  stability REAL NOT NULL DEFAULT 0.0,
  difficulty REAL NOT NULL DEFAULT 0.0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_rating INTEGER CHECK (last_rating IS NULL OR last_rating IN (1, 2, 3, 4)),
  last_review_at INTEGER,
  due_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_sub, quiz_item_id)
);

CREATE TABLE IF NOT EXISTS user_discussions (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL,
  user_sub TEXT NOT NULL REFERENCES auth_users(sub) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body_md TEXT NOT NULL,
  is_solution_showcase INTEGER NOT NULL DEFAULT 0 CHECK (is_solution_showcase IN (0, 1)),
  upvotes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tracks_sort ON tracks(sort_order, number);
CREATE INDEX IF NOT EXISTS idx_projects_track_sort ON projects(track_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_exercises_project_order ON exercises(project_id, order_num);
CREATE INDEX IF NOT EXISTS idx_user_snapshots_lookup ON user_snapshots(user_sub, exercise_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notes_project ON user_notes(user_sub, project_id);
CREATE INDEX IF NOT EXISTS idx_user_fsrs_due ON user_fsrs_cards(user_sub, due_at);
CREATE INDEX IF NOT EXISTS idx_user_discussions_ex ON user_discussions(exercise_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);
