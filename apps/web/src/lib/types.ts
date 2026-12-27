export type SourceType = "book" | "rfc" | "official_doc" | "paper" | "codebase";
export type RuntimeTier = "wasm" | "cloud_sandbox" | "local_cli";
export type TrackStatus = "active" | "metadata_only";
export type ProjectDifficulty = "foundation" | "intermediate" | "advanced";
export type CurriculumStage =
  | "first_principles"
  | "beginner"
  | "intermediate"
  | "advanced";
export type VerificationMode =
  | "unit_tests"
  | "contract_tests"
  | "eval_harness"
  | "cli_receipt";

export interface LaymanStep {
  title: string;
  explanation: string;
  analogy?: string;
}

export interface SourceEntry {
  id: string;
  type: SourceType;
  title: string;
  authors: string[];
  year: number;
  isbn?: string;
  publisher?: string;
  url: string;
}

export interface ConceptSourceRef {
  source_id: string;
  section: string;
  url?: string;
}

export interface QuizItem {
  id: string;
  question: string;
  expected_answer: string;
  explanation: string;
  common_misconception: string;
}

export interface Concept {
  id: string;
  title: string;
  license: string;
  definition: string;
  layman_steps: LaymanStep[];
  tags: string[];
  sources: ConceptSourceRef[];
  quiz: QuizItem[];
}

export interface PlannedProject {
  title: string;
  summary: string;
  runtime_tier: RuntimeTier;
}

export interface Track {
  id: string;
  number: string;
  title: string;
  tagline: string;
  status: TrackStatus;
  core_focus: string[];
  primary_stack: string[];
  builds_on_tracks: string[];
  projects: string[];
  planned_projects: PlannedProject[];
  license: string;
}

export interface ReadAndInvestigateItem {
  repo: string;
  url: string;
  target_paths: string[];
  focus_question: string;
}

export interface VerificationSpec {
  mode: VerificationMode;
  command: string;
  rubric: string[];
}

export interface Exercise {
  id: string;
  slug: string;
  project_id: string;
  title: string;
  order: number;
  stage: CurriculumStage;
  estimated_minutes: number;
  runtime_tier: RuntimeTier;
  concepts: string[];
  layman_steps: LaymanStep[];
  try_first: string[];
  scope_guardrails: string[];
  verification_spec: VerificationSpec;
  starter_files: string[];
  test_files: string[];
  license: string;
  prompt_md: string;
  prompt_html: string;
  prompt_summary: string;
}

export interface Project {
  id: string;
  track_id: string;
  title: string;
  difficulty: ProjectDifficulty;
  stage: CurriculumStage;
  estimated_hours: number;
  runtime_tier: RuntimeTier;
  stack: string[];
  builds_on: string[];
  plain_english_summary: string;
  first_pass: string;
  final_capstone: string;
  read_and_investigate: ReadAndInvestigateItem[];
  exercises: string[];
  license: string;
  overview_md: string;
  overview_html: string;
  overview_summary: string;
}

export interface CurriculumData {
  tracks: Track[];
  projects: Project[];
  exercises: Exercise[];
  concepts: Concept[];
  sources: SourceEntry[];
}

export type PrincipleCategory =
  | "solid"
  | "code_craft"
  | "architecture"
  | "reliability_security";

export interface EngineeringPrinciple {
  id: string;
  acronym: string;
  title: string;
  category: PrincipleCategory;
  one_liner: string;
  plain_english: string;
  layman_analogy: string;
  when_to_apply: string[];
  anti_patterns: string[];
  bad_code: string;
  good_code: string;
  code_language: string;
  related_tracks: string[];
  source_citation: string;
  source_url: string;
  sort_order: number;
  updated_at?: string;
}

export interface SearchEntry {
  id: string;
  kind: "track" | "project" | "exercise" | "concept" | "source" | "principle";
  title: string;
  subtitle: string;
  keywords: string;
  href: string;
  docsHref: string;
}
