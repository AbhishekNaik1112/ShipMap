CREATE TABLE IF NOT EXISTS principles (
  id TEXT PRIMARY KEY,
  acronym TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('solid', 'code_craft', 'architecture', 'reliability_security')),
  one_liner TEXT NOT NULL,
  plain_english TEXT NOT NULL,
  layman_analogy TEXT NOT NULL,
  when_to_apply_json TEXT NOT NULL,
  anti_patterns_json TEXT NOT NULL,
  bad_code TEXT NOT NULL,
  good_code TEXT NOT NULL,
  code_language TEXT NOT NULL DEFAULT 'typescript',
  related_tracks_json TEXT NOT NULL DEFAULT '[]',
  source_citation TEXT NOT NULL,
  source_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_principles_category_sort ON principles(category, sort_order);
