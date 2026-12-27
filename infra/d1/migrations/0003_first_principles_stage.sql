CREATE TABLE IF NOT EXISTS _mig_exercises_0003 AS
SELECT * FROM exercises;

DROP TABLE exercises;

CREATE TABLE projects_new (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('foundation', 'intermediate', 'advanced')),
  stage TEXT NOT NULL DEFAULT 'intermediate' CHECK (stage IN ('first_principles', 'beginner', 'intermediate', 'advanced')),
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

INSERT INTO projects_new (
  id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
  stack_json, builds_on_json, first_pass, final_capstone,
  read_and_investigate_json, overview_md, plain_english_summary,
  license, sort_order, updated_at
)
SELECT
  id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
  stack_json, builds_on_json, first_pass, final_capstone,
  read_and_investigate_json, overview_md, plain_english_summary,
  license, sort_order, updated_at
FROM projects;

DROP TABLE projects;
ALTER TABLE projects_new RENAME TO projects;
CREATE INDEX IF NOT EXISTS idx_projects_track_sort ON projects(track_id, sort_order);

CREATE TABLE exercises (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  order_num INTEGER NOT NULL CHECK (order_num >= 1),
  stage TEXT NOT NULL DEFAULT 'intermediate' CHECK (stage IN ('first_principles', 'beginner', 'intermediate', 'advanced')),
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

INSERT INTO exercises (
  id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier,
  concepts_json, try_first_json, scope_guardrails_json, verification_spec_json,
  starter_files_json, test_files_json, prompt_md, layman_steps_json,
  license, updated_at
)
SELECT
  id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier,
  concepts_json, try_first_json, scope_guardrails_json, verification_spec_json,
  starter_files_json, test_files_json, prompt_md, layman_steps_json,
  license, updated_at
FROM _mig_exercises_0003;

DROP TABLE _mig_exercises_0003;
CREATE INDEX IF NOT EXISTS idx_exercises_project_order ON exercises(project_id, order_num);
