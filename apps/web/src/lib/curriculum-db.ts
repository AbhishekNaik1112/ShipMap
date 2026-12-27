import fs from "node:fs";
import path from "node:path";
import { marked } from "marked";
import { getCurriculum, normalizeLaymanSteps } from "./content";
import { d1Query, isD1Configured } from "./d1-client";
import { resolveContainedPath } from "./studio-content";
import type {
  Concept,
  ConceptSourceRef,
  CurriculumData,
  CurriculumStage,
  Exercise,
  LaymanStep,
  PlannedProject,
  Project,
  ProjectDifficulty,
  QuizItem,
  ReadAndInvestigateItem,
  RuntimeTier,
  SourceEntry,
  SourceType,
  Track,
  TrackStatus,
  VerificationSpec,
} from "./types";

export type { CurriculumStage, LaymanStep };
export { normalizeLaymanSteps };

export interface ExerciseFileContent {
  path: string;
  content: string;
}

export interface AdminTrack extends Track {
  sort_order?: number;
  updated_at?: string;
}

export interface AdminProject extends Project {
  sort_order?: number;
  updated_at?: string;
}

export interface AdminExercise extends Exercise {
  starter_file_contents: ExerciseFileContent[];
  test_file_contents: ExerciseFileContent[];
  updated_at?: string;
}

export interface AdminConcept extends Concept {
  updated_at?: string;
}

export interface AdminSource extends SourceEntry {
  updated_at?: string;
}

export interface CurriculumSnapshot {
  source: "d1" | "disk";
  tracks: AdminTrack[];
  projects: AdminProject[];
  exercises: AdminExercise[];
  concepts: AdminConcept[];
  sources: AdminSource[];
}

export interface CurriculumValidationResult {
  valid: boolean;
  errors: string[];
  stats: {
    tracks: number;
    projects: number;
    exercises: number;
    concepts: number;
    sources: number;
  };
}

export type CurriculumEntityKind =
  | "track"
  | "project"
  | "exercise"
  | "concept"
  | "source";

export interface EntityValidationResult {
  ok: boolean;
  status: 200 | 400 | 404 | 409;
  errors: string[];
}

interface DbTrackRow {
  id: string;
  number: string;
  title: string;
  tagline: string;
  status: TrackStatus;
  core_focus_json: string;
  primary_stack_json: string;
  builds_on_tracks_json: string;
  planned_projects_json: string;
  license: string;
  sort_order: number;
  updated_at: string;
}

interface DbProjectRow {
  id: string;
  track_id: string;
  title: string;
  difficulty: ProjectDifficulty;
  stage: CurriculumStage;
  estimated_hours: number;
  runtime_tier: RuntimeTier;
  stack_json: string;
  builds_on_json: string;
  first_pass: string;
  final_capstone: string;
  read_and_investigate_json: string;
  overview_md: string;
  plain_english_summary: string;
  license: string;
  sort_order: number;
  updated_at: string;
}

interface DbExerciseRow {
  id: string;
  project_id: string;
  slug: string;
  title: string;
  order_num: number;
  stage: CurriculumStage;
  estimated_minutes: number;
  runtime_tier: RuntimeTier;
  concepts_json: string;
  try_first_json: string;
  scope_guardrails_json: string;
  verification_spec_json: string;
  starter_files_json: string;
  test_files_json: string;
  prompt_md: string;
  layman_steps_json: string;
  license: string;
  updated_at: string;
}

interface DbConceptRow {
  id: string;
  title: string;
  definition: string;
  layman_steps_json: string;
  tags_json: string;
  sources_json: string;
  quiz_json: string;
  license: string;
  updated_at: string;
}

interface DbSourceRow {
  id: string;
  type: SourceType;
  title: string;
  authors_json: string;
  year: number;
  isbn: string | null;
  publisher: string | null;
  url: string;
  updated_at: string;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EXERCISE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TRACK_NUMBER_RE = /^0[0-9]$/;
const VALID_SOURCE_TYPES = new Set<string>(["book", "rfc", "official_doc", "paper", "codebase"]);
const VALID_RUNTIME_TIERS = new Set<string>(["wasm", "cloud_sandbox", "local_cli"]);
const VALID_TRACK_STATUSES = new Set<string>(["active", "metadata_only"]);
const VALID_DIFFICULTIES = new Set<string>(["foundation", "intermediate", "advanced"]);
const VALID_STAGES = new Set<string>(["beginner", "intermediate", "advanced"]);
const STAGE_RANK: Record<CurriculumStage, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};
const VALID_VERIFICATION_MODES = new Set<string>([
  "unit_tests",
  "contract_tests",
  "eval_harness",
  "cli_receipt",
]);

const PLACEHOLDER_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["TBD", /\bTBD\b/],
  ["FIXME", /\bFIXME\b/],
  ["lorem ipsum", /lorem\s+ipsum/i],
  ["coming soon", /\bcoming\s+soon\b/i],
  ["insert ... here", /\binsert\s+\S+(?:\s+\S+){0,3}\s+here\b/i],
  ["[placeholder]", /\[placeholder\]/i],
  ["TODO", /(?:\bTODO\b|TODO:)/],
];

const OUT_OF_SCOPE_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["OS kernel", /\b(?:os\s+kernel|kernel\s+module|kernel\s+panic|linux\s+kernel)\b/i],
  ["device driver", /\bdevice\s+driver\b/i],
  ["bare-metal", /\bbare[- ]metal\b/i],
  ["x86/ARM assembly", /\b(?:x86(?:_64)?|arm64)\s+assembly\b/i],
  ["bootloader", /\bboot\s*loader\b/i],
  ["memory allocator", /\bcustom\s+(?:malloc|memory\s+allocator)\b/i],
  ["page table / IDT", /\b(?:interrupt\s+descriptor\s+table|page\s+table\s+walk)\b/i],
];

export function mapDifficultyToStage(
  difficulty: ProjectDifficulty,
  explicitStage?: string | null
): CurriculumStage {
  if (
    explicitStage === "beginner" ||
    explicitStage === "intermediate" ||
    explicitStage === "advanced"
  ) {
    return explicitStage;
  }
  if (difficulty === "foundation") {
    return "beginner";
  }
  return difficulty === "advanced" ? "advanced" : "intermediate";
}

function renderMarkdown(md: string): string {
  const parsed = marked.parse(md, { async: false, gfm: true, breaks: false });
  return typeof parsed === "string" ? parsed : "";
}

function extractSummary(md: string): string {
  const lines = md
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !line.startsWith("#") &&
        !line.startsWith("-") &&
        !line.startsWith("*")
    );
  const first = lines[0] ?? "";
  return first.replace(/`([^`]+)`/g, "$1").slice(0, 260);
}

function parseJsonColumn<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function resolveContentDir(): string | null {
  const envDir = process.env.SHIPMAP_CONTENT_DIR;
  if (envDir && fs.existsSync(envDir)) {
    return envDir;
  }
  const fromAppsWeb = path.resolve(process.cwd(), "../../content");
  if (fs.existsSync(fromAppsWeb)) {
    return fromAppsWeb;
  }
  const fromRepoRoot = path.resolve(process.cwd(), "content");
  if (fs.existsSync(fromRepoRoot)) {
    return fromRepoRoot;
  }
  return null;
}

function readDiskFileContents(
  contentDir: string | null,
  projectId: string,
  slug: string,
  bucket: "starter" | "tests",
  relPaths: string[]
): ExerciseFileContent[] {
  if (!contentDir) {
    return relPaths.map((p) => ({ path: p, content: "" }));
  }
  const projectsRoot = path.join(contentDir, "projects");
  try {
    const exDir = resolveContainedPath(
      projectsRoot,
      path.join(projectId, "exercises", slug)
    );
    const baseDir = path.join(exDir, bucket);
    return relPaths.map((rel) => {
      const normalized = rel.replace(/\\/g, "/");
      const absPath = resolveContainedPath(baseDir, normalized);
      return {
        path: normalized,
        content: fs.existsSync(absPath) ? fs.readFileSync(absPath, "utf-8") : "",
      };
    });
  } catch {
    return relPaths.map((p) => ({ path: p, content: "" }));
  }
}

export async function loadCurriculumSnapshot(): Promise<CurriculumSnapshot> {
  if (!isD1Configured()) {
    const disk = getCurriculum();
    const contentDir = resolveContentDir();

    const projectStageById = new Map<string, CurriculumStage>();
    const projects: AdminProject[] = disk.projects.map((p, idx) => {
      const stage = mapDifficultyToStage(p.difficulty, p.stage);
      projectStageById.set(p.id, stage);
      return {
        ...p,
        stage,
        plain_english_summary: p.plain_english_summary ?? "",
        sort_order: idx,
      };
    });

    const exercises: AdminExercise[] = disk.exercises.map((e) => ({
      ...e,
      stage: e.stage ?? projectStageById.get(e.project_id) ?? "intermediate",
      layman_steps: normalizeLaymanSteps(e.layman_steps),
      starter_file_contents: readDiskFileContents(
        contentDir,
        e.project_id,
        e.slug,
        "starter",
        e.starter_files
      ),
      test_file_contents: readDiskFileContents(
        contentDir,
        e.project_id,
        e.slug,
        "tests",
        e.test_files
      ),
    }));

    const tracks: AdminTrack[] = disk.tracks.map((t) => ({
      ...t,
      sort_order: Number.parseInt(t.number, 10) || 0,
    }));

    const concepts: AdminConcept[] = disk.concepts.map((c) => ({
      ...c,
      layman_steps: normalizeLaymanSteps(c.layman_steps),
    }));

    const sources: AdminSource[] = disk.sources.map((s) => ({ ...s }));

    return {
      source: "disk",
      tracks,
      projects,
      exercises,
      concepts,
      sources,
    };
  }

  const [trackRes, projectRes, exerciseRes, conceptRes, sourceRes] =
    await Promise.all([
      d1Query<DbTrackRow>(
        "SELECT id, number, title, tagline, status, core_focus_json, primary_stack_json, builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at FROM tracks ORDER BY sort_order ASC, number ASC, id ASC"
      ),
      d1Query<DbProjectRow>(
        "SELECT id, track_id, title, difficulty, stage, estimated_hours, runtime_tier, stack_json, builds_on_json, first_pass, final_capstone, read_and_investigate_json, overview_md, plain_english_summary, license, sort_order, updated_at FROM projects ORDER BY sort_order ASC, id ASC"
      ),
      d1Query<DbExerciseRow>(
        "SELECT id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier, concepts_json, try_first_json, scope_guardrails_json, verification_spec_json, starter_files_json, test_files_json, prompt_md, layman_steps_json, license, updated_at FROM exercises ORDER BY project_id ASC, order_num ASC, slug ASC"
      ),
      d1Query<DbConceptRow>(
        "SELECT id, title, definition, layman_steps_json, tags_json, sources_json, quiz_json, license, updated_at FROM concepts ORDER BY id ASC"
      ),
      d1Query<DbSourceRow>(
        "SELECT id, type, title, authors_json, year, isbn, publisher, url, updated_at FROM sources ORDER BY id ASC"
      ),
    ]);

  const exercisesByProject = new Map<string, AdminExercise[]>();
  const exercises: AdminExercise[] = exerciseRes.results.map((row) => {
    const starterContents = parseJsonColumn<ExerciseFileContent[]>(
      row.starter_files_json,
      []
    );
    const testContents = parseJsonColumn<ExerciseFileContent[]>(
      row.test_files_json,
      []
    );
    const ex: AdminExercise = {
      id: row.id,
      slug: row.slug,
      project_id: row.project_id,
      title: row.title,
      order: Number(row.order_num),
      stage: mapDifficultyToStage("intermediate", row.stage),
      estimated_minutes: Number(row.estimated_minutes),
      runtime_tier: row.runtime_tier,
      concepts: parseJsonColumn<string[]>(row.concepts_json, []),
      try_first: parseJsonColumn<string[]>(row.try_first_json, []),
      scope_guardrails: parseJsonColumn<string[]>(row.scope_guardrails_json, []),
      verification_spec: parseJsonColumn<VerificationSpec>(
        row.verification_spec_json,
        { mode: "unit_tests", command: "", rubric: [] }
      ),
      starter_files: starterContents.map((f) => f.path),
      test_files: testContents.map((f) => f.path),
      starter_file_contents: starterContents,
      test_file_contents: testContents,
      license: row.license,
      prompt_md: row.prompt_md,
      prompt_html: renderMarkdown(row.prompt_md),
      prompt_summary: extractSummary(row.prompt_md),
      layman_steps: normalizeLaymanSteps(
        parseJsonColumn<unknown>(row.layman_steps_json, [])
      ),
      updated_at: row.updated_at,
    };
    const list = exercisesByProject.get(row.project_id) ?? [];
    list.push(ex);
    exercisesByProject.set(row.project_id, list);
    return ex;
  });

  const projectsByTrack = new Map<string, AdminProject[]>();
  const projects: AdminProject[] = projectRes.results.map((row) => {
    const projExercises = (exercisesByProject.get(row.id) ?? []).sort(
      (a, b) => a.order - b.order
    );
    const proj: AdminProject = {
      id: row.id,
      track_id: row.track_id,
      title: row.title,
      difficulty: row.difficulty,
      stage: mapDifficultyToStage(row.difficulty, row.stage),
      estimated_hours: Number(row.estimated_hours),
      runtime_tier: row.runtime_tier,
      stack: parseJsonColumn<string[]>(row.stack_json, []),
      builds_on: parseJsonColumn<string[]>(row.builds_on_json, []),
      first_pass: row.first_pass,
      final_capstone: row.final_capstone,
      read_and_investigate: parseJsonColumn<ReadAndInvestigateItem[]>(
        row.read_and_investigate_json,
        []
      ),
      exercises: projExercises.map((e) => e.slug),
      license: row.license,
      overview_md: row.overview_md,
      overview_html: renderMarkdown(row.overview_md),
      overview_summary: extractSummary(row.overview_md),
      plain_english_summary: row.plain_english_summary ?? "",
      sort_order: Number(row.sort_order),
      updated_at: row.updated_at,
    };
    const list = projectsByTrack.get(row.track_id) ?? [];
    list.push(proj);
    projectsByTrack.set(row.track_id, list);
    return proj;
  });

  const tracks: AdminTrack[] = trackRes.results.map((row) => {
    const trackProjects = (projectsByTrack.get(row.id) ?? []).sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
    );
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      tagline: row.tagline,
      status: row.status,
      core_focus: parseJsonColumn<string[]>(row.core_focus_json, []),
      primary_stack: parseJsonColumn<string[]>(row.primary_stack_json, []),
      builds_on_tracks: parseJsonColumn<string[]>(row.builds_on_tracks_json, []),
      projects: row.status === "active" ? trackProjects.map((p) => p.id) : [],
      planned_projects: parseJsonColumn<PlannedProject[]>(
        row.planned_projects_json,
        []
      ),
      license: row.license,
      sort_order: Number(row.sort_order),
      updated_at: row.updated_at,
    };
  });

  const concepts: AdminConcept[] = conceptRes.results.map((row) => ({
    id: row.id,
    title: row.title,
    license: row.license,
    definition: row.definition,
    layman_steps: normalizeLaymanSteps(
      parseJsonColumn<unknown>(row.layman_steps_json, [])
    ),
    tags: parseJsonColumn<string[]>(row.tags_json, []),
    sources: parseJsonColumn<ConceptSourceRef[]>(row.sources_json, []),
    quiz: parseJsonColumn<QuizItem[]>(row.quiz_json, []),
    updated_at: row.updated_at,
  }));

  const sources: AdminSource[] = sourceRes.results.map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    authors: parseJsonColumn<string[]>(row.authors_json, []),
    year: Number(row.year),
    ...(row.isbn ? { isbn: row.isbn } : {}),
    ...(row.publisher ? { publisher: row.publisher } : {}),
    url: row.url,
    updated_at: row.updated_at,
  }));

  return {
    source: "d1",
    tracks,
    projects,
    exercises,
    concepts,
    sources,
  };
}

export async function getCurriculumFromDb(): Promise<CurriculumData> {
  const snapshot = await loadCurriculumSnapshot();
  return {
    tracks: snapshot.tracks,
    projects: snapshot.projects,
    exercises: snapshot.exercises,
    concepts: snapshot.concepts,
    sources: snapshot.sources,
  };
}

export function isValidIsbn(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s-]+/g, "");
  if (cleaned.length === 10) {
    if (!/^\d{9}[\dXx]$/.test(cleaned)) {
      return false;
    }
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const ch = cleaned[i]!;
      const digit = ch === "X" || ch === "x" ? 10 : Number.parseInt(ch, 10);
      total += (10 - i) * digit;
    }
    return total % 11 === 0;
  }
  if (cleaned.length === 13) {
    if (!/^\d{13}$/.test(cleaned)) {
      return false;
    }
    let total = 0;
    for (let i = 0; i < 12; i++) {
      const digit = Number.parseInt(cleaned[i]!, 10);
      total += digit * (i % 2 === 0 ? 1 : 3);
    }
    const checkDigit = (10 - (total % 10)) % 10;
    return checkDigit === Number.parseInt(cleaned[12]!, 10);
  }
  return false;
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeRelativeFilePath(relPath: string): boolean {
  if (!relPath || typeof relPath !== "string") {
    return false;
  }
  if (
    relPath.startsWith("/") ||
    relPath.startsWith("\\") ||
    /^[a-zA-Z]:/.test(relPath)
  ) {
    return false;
  }
  const normalized = relPath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return !segments.some((seg) => seg === "" || seg === "." || seg === "..");
}

function checkProseText(text: string, context: string, errors: string[]): void {
  for (const [label, pattern] of PLACEHOLDER_PATTERNS) {
    if (pattern.test(text)) {
      errors.push(`Placeholder marker (${label}) found in ${context}`);
    }
  }
  for (const [label, pattern] of OUT_OF_SCOPE_PATTERNS) {
    if (pattern.test(text)) {
      errors.push(`Out-of-scope low-level topic (${label}) found in ${context}`);
    }
  }
}

export function detectDagCycles(
  graph: Map<string, string[]>,
  label: string
): string[] {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  for (const id of graph.keys()) {
    color.set(id, WHITE);
  }

  const stack: string[] = [];
  const errors: string[] = [];

  const dfs = (node: string): void => {
    color.set(node, GRAY);
    stack.push(node);
    const deps = graph.get(node) ?? [];
    for (const dep of deps) {
      if (!graph.has(dep)) continue;
      const state = color.get(dep) ?? WHITE;
      if (state === GRAY) {
        const idx = stack.indexOf(dep);
        const chain = [...stack.slice(idx), dep].join(" -> ");
        errors.push(`${label} dependency cycle detected: ${chain}`);
      } else if (state === WHITE) {
        dfs(dep);
      }
    }
    stack.pop();
    color.set(node, BLACK);
  };

  for (const node of Array.from(graph.keys()).sort()) {
    if (color.get(node) === WHITE) {
      dfs(node);
    }
  }

  return errors;
}

function asNonEmptyTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateSourceEntity(source: Partial<AdminSource>, errors: string[]): void {
  const sid = typeof source.id === "string" ? source.id : "";
  if (!SLUG_RE.test(sid) || sid.length < 2) {
    errors.push(`Source id '${sid}' must be a lowercase kebab-case slug`);
  }
  if (!VALID_SOURCE_TYPES.has(String(source.type ?? ""))) {
    errors.push(`Source '${sid}' has invalid type '${String(source.type ?? "")}'`);
  }
  if (typeof source.title !== "string" || source.title.trim().length < 2) {
    errors.push(`Source '${sid}' title must be at least 2 characters`);
  }
  if (
    !Array.isArray(source.authors) ||
    source.authors.length === 0 ||
    source.authors.some((a) => typeof a !== "string" || !a.trim())
  ) {
    errors.push(`Source '${sid}' must have at least one non-blank author`);
  }
  const year = Number(source.year);
  if (!Number.isInteger(year) || year < 1960 || year > 2030) {
    errors.push(`Source '${sid}' year must be an integer between 1960 and 2030`);
  }
  if (typeof source.url !== "string" || !isValidHttpUrl(source.url)) {
    errors.push(`Source '${sid}' requires a valid http(s) URL`);
  }
  if (source.type === "book") {
    if (typeof source.isbn !== "string" || !isValidIsbn(source.isbn)) {
      errors.push(`Book source '${sid}' requires a valid ISBN-10 or ISBN-13`);
    }
    if (typeof source.publisher !== "string" || !source.publisher.trim()) {
      errors.push(`Book source '${sid}' requires a non-empty publisher`);
    }
  } else if (
    source.isbn !== undefined &&
    source.isbn !== null &&
    (typeof source.isbn !== "string" || (source.isbn.trim() !== "" && !isValidIsbn(source.isbn)))
  ) {
    errors.push(`Source '${sid}' has invalid ISBN '${String(source.isbn)}'`);
  }
  checkProseText(
    `${typeof source.title === "string" ? source.title : ""} ${typeof source.publisher === "string" ? source.publisher : ""}`,
    `source '${sid}'`,
    errors
  );
}

function validateLaymanSteps(
  rawSteps: unknown,
  context: string,
  requireAnalogy: boolean,
  errors: string[]
): void {
  if (!Array.isArray(rawSteps) || rawSteps.length < 3 || rawSteps.length > 4) {
    errors.push(`${context} layman_steps must contain 3-4 LaymanStep items`);
    return;
  }
  let analogyCount = 0;
  for (let idx = 0; idx < rawSteps.length; idx++) {
    const raw = rawSteps[idx] as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${context} layman_steps[${idx}] must be an object`);
      continue;
    }
    const step = raw as Record<string, unknown>;
    const title = typeof step.title === "string" ? step.title.trim() : "";
    const explanation =
      typeof step.explanation === "string" ? step.explanation.trim() : "";
    if (title.length < 3 || title.length > 120) {
      errors.push(
        `${context} layman_steps[${idx}] title must be 3-120 characters (got ${title.length})`
      );
    }
    if (explanation.length < 20 || explanation.length > 650) {
      errors.push(
        `${context} layman_steps[${idx}] explanation must be 20-650 characters (got ${explanation.length})`
      );
    }
    let analogy = "";
    if (step.analogy !== undefined && step.analogy !== null) {
      if (typeof step.analogy !== "string") {
        errors.push(`${context} layman_steps[${idx}] analogy must be a string`);
      } else {
        analogy = step.analogy.trim();
        if (analogy.length > 0) {
          if (analogy.length < 10 || analogy.length > 400) {
            errors.push(
              `${context} layman_steps[${idx}] analogy must be 10-400 characters when provided`
            );
          } else {
            analogyCount += 1;
          }
        }
      }
    }
    checkProseText(
      `${title} ${explanation} ${analogy}`,
      `${context} layman_steps[${idx}]`,
      errors
    );
  }
  if (requireAnalogy && analogyCount === 0) {
    errors.push(
      `${context} must include an everyday analogy (>= 10 chars) in at least one layman_step`
    );
  }
}

function validateConceptEntity(
  concept: Partial<AdminConcept>,
  sourceIds: Set<string>,
  errors: string[]
): void {
  const cid = typeof concept.id === "string" ? concept.id : "";
  if (!SLUG_RE.test(cid) || cid.length < 2) {
    errors.push(`Concept id '${cid}' must be a lowercase kebab-case slug`);
  }
  if (typeof concept.title !== "string" || concept.title.trim().length < 2) {
    errors.push(`Concept '${cid}' title must be at least 2 characters`);
  }
  if (concept.license !== "CC-BY-4.0") {
    errors.push(`Concept '${cid}' license must be 'CC-BY-4.0'`);
  }
  const defStr = typeof concept.definition === "string" ? concept.definition.trim() : "";
  const defLen = defStr.length;
  if (defLen < 40 || defLen > 650) {
    errors.push(`Concept '${cid}' definition must be 40-650 characters (got ${defLen})`);
  }
  validateLaymanSteps(concept.layman_steps, `Concept '${cid}'`, true, errors);
  if (
    !Array.isArray(concept.tags) ||
    concept.tags.length === 0 ||
    concept.tags.some((t) => typeof t !== "string" || !t.trim())
  ) {
    errors.push(`Concept '${cid}' must have at least one non-blank tag`);
  }
  if (!Array.isArray(concept.sources) || concept.sources.length === 0) {
    errors.push(`Concept '${cid}' must cite at least one source`);
  } else {
    for (let idx = 0; idx < concept.sources.length; idx++) {
      const ref = concept.sources[idx] as unknown;
      if (!ref || typeof ref !== "object" || Array.isArray(ref)) {
        errors.push(`Concept '${cid}' source ref at index ${idx} must be an object`);
        continue;
      }
      const refObj = ref as Record<string, unknown>;
      const refSourceId = asNonEmptyTrimmedString(refObj.source_id);
      if (!refSourceId) {
        errors.push(`Concept '${cid}' source ref at index ${idx} requires a string source_id`);
      } else if (!sourceIds.has(refSourceId)) {
        errors.push(`Concept '${cid}' references unknown source_id '${refSourceId}'`);
      }
      if (typeof refObj.section !== "string" || refObj.section.trim().length < 2) {
        errors.push(
          `Concept '${cid}' source ref '${refSourceId ?? idx}' requires a section of at least 2 characters`
        );
      }
      if (
        refObj.url !== undefined &&
        refObj.url !== null &&
        refObj.url !== "" &&
        (typeof refObj.url !== "string" || !isValidHttpUrl(refObj.url))
      ) {
        errors.push(`Concept '${cid}' source ref '${refSourceId ?? idx}' has invalid URL`);
      }
    }
  }

  if (!Array.isArray(concept.quiz) || concept.quiz.length !== 3) {
    errors.push(`Concept '${cid}' must have exactly 3 quiz items`);
  } else {
    const localQuizIds = new Set<string>();
    for (let idx = 0; idx < concept.quiz.length; idx++) {
      const qRaw = concept.quiz[idx] as unknown;
      if (!qRaw || typeof qRaw !== "object" || Array.isArray(qRaw)) {
        errors.push(`Concept '${cid}' quiz item at index ${idx} must be an object`);
        continue;
      }
      const q = qRaw as Record<string, unknown>;
      const qid = typeof q.id === "string" ? q.id : "";
      if (!SLUG_RE.test(qid) || qid.length < 3) {
        errors.push(`Concept '${cid}' quiz item id '${qid}' must be a lowercase kebab-case slug`);
      }
      if (qid && localQuizIds.has(qid)) {
        errors.push(`Concept '${cid}' has duplicate quiz item id '${qid}'`);
      }
      if (qid) {
        localQuizIds.add(qid);
      }
      const question = typeof q.question === "string" ? q.question : "";
      const expectedAnswer = typeof q.expected_answer === "string" ? q.expected_answer : "";
      const explanation = typeof q.explanation === "string" ? q.explanation : "";
      const commonMisconception =
        typeof q.common_misconception === "string" ? q.common_misconception : "";

      if (question.trim().length < 15) {
        errors.push(`Concept '${cid}' quiz item '${qid}' question must be >= 15 chars`);
      }
      if (expectedAnswer.trim().length < 15) {
        errors.push(`Concept '${cid}' quiz item '${qid}' expected_answer must be >= 15 chars`);
      }
      if (explanation.trim().length < 15) {
        errors.push(`Concept '${cid}' quiz item '${qid}' explanation must be >= 15 chars`);
      }
      if (commonMisconception.trim().length < 15) {
        errors.push(
          `Concept '${cid}' quiz item '${qid}' common_misconception must be >= 15 chars`
        );
      }
      checkProseText(
        `${question} ${expectedAnswer} ${explanation} ${commonMisconception}`,
        `concept '${cid}' quiz '${qid}'`,
        errors
      );
    }
  }
  checkProseText(
    `${typeof concept.title === "string" ? concept.title : ""} ${defStr}`,
    `concept '${cid}'`,
    errors
  );
}

function validateTrackEntity(
  track: Partial<AdminTrack>,
  errors: string[],
  requireActiveProjects: boolean
): void {
  const tid = typeof track.id === "string" ? track.id : "";
  if (!SLUG_RE.test(tid) || tid.length < 3) {
    errors.push(`Track id '${tid}' must be a lowercase kebab-case slug`);
  }
  if (!TRACK_NUMBER_RE.test(String(track.number ?? ""))) {
    errors.push(
      `Track '${tid}' number '${String(track.number ?? "")}' must be between '00' and '09'`
    );
  }
  if (typeof track.title !== "string" || track.title.trim().length < 3) {
    errors.push(`Track '${tid}' title must be at least 3 characters`);
  }
  if (typeof track.tagline !== "string" || track.tagline.trim().length < 15) {
    errors.push(`Track '${tid}' tagline must be at least 15 characters`);
  }
  if (!VALID_TRACK_STATUSES.has(String(track.status ?? ""))) {
    errors.push(`Track '${tid}' has invalid status '${String(track.status ?? "")}'`);
  }
  if (
    !Array.isArray(track.core_focus) ||
    track.core_focus.length === 0 ||
    track.core_focus.some((cf) => typeof cf !== "string" || !cf.trim())
  ) {
    errors.push(`Track '${tid}' must define at least one core_focus item`);
  }
  if (
    !Array.isArray(track.primary_stack) ||
    track.primary_stack.length === 0 ||
    track.primary_stack.some((ps) => typeof ps !== "string" || !ps.trim())
  ) {
    errors.push(`Track '${tid}' must define at least one primary_stack item`);
  }
  if (track.license !== "CC-BY-4.0") {
    errors.push(`Track '${tid}' license must be 'CC-BY-4.0'`);
  }
  if (track.status === "active") {
    if (requireActiveProjects && (!Array.isArray(track.projects) || track.projects.length === 0)) {
      errors.push(`Active track '${tid}' must list at least one project`);
    }
  } else if (track.status === "metadata_only") {
    if (Array.isArray(track.projects) && track.projects.length > 0) {
      errors.push(`Metadata-only track '${tid}' cannot contain active projects`);
    }
    if (!Array.isArray(track.planned_projects) || track.planned_projects.length === 0) {
      errors.push(`Metadata-only track '${tid}' must define planned_projects`);
    } else {
      for (let idx = 0; idx < track.planned_projects.length; idx++) {
        const ppRaw = track.planned_projects[idx] as unknown;
        if (!ppRaw || typeof ppRaw !== "object" || Array.isArray(ppRaw)) {
          errors.push(`Track '${tid}' planned_projects[${idx}] must be an object`);
          continue;
        }
        const pp = ppRaw as Record<string, unknown>;
        if (typeof pp.title !== "string" || pp.title.trim().length < 3) {
          errors.push(`Track '${tid}' planned_projects[${idx}] title must be >= 3 chars`);
        }
        if (typeof pp.summary !== "string" || pp.summary.trim().length < 15) {
          errors.push(`Track '${tid}' planned_projects[${idx}] summary must be >= 15 chars`);
        }
        if (!VALID_RUNTIME_TIERS.has(String(pp.runtime_tier ?? ""))) {
          errors.push(`Track '${tid}' planned_projects[${idx}] has invalid runtime_tier`);
        }
      }
    }
  }
  checkProseText(
    `${typeof track.title === "string" ? track.title : ""} ${typeof track.tagline === "string" ? track.tagline : ""}`,
    `track '${tid}'`,
    errors
  );
}

function validateProjectEntity(
  project: Partial<AdminProject>,
  tracksById: Map<string, AdminTrack>,
  errors: string[],
  requireThreeExercises: boolean
): void {
  const pid = typeof project.id === "string" ? project.id : "";
  if (!SLUG_RE.test(pid) || pid.length < 2) {
    errors.push(`Project id '${pid}' must be a lowercase kebab-case slug`);
  }
  const track = tracksById.get(typeof project.track_id === "string" ? project.track_id : "");
  if (!track) {
    errors.push(`Project '${pid}' references unknown track_id '${String(project.track_id ?? "")}'`);
  } else if (track.status !== "active") {
    errors.push(`Project '${pid}' belongs to non-active track '${track.id}'`);
  }
  if (typeof project.title !== "string" || project.title.trim().length < 3) {
    errors.push(`Project '${pid}' title must be at least 3 characters`);
  }
  if (!VALID_DIFFICULTIES.has(String(project.difficulty ?? ""))) {
    errors.push(`Project '${pid}' has invalid difficulty '${String(project.difficulty ?? "")}'`);
  }
  if (!VALID_STAGES.has(String(project.stage ?? ""))) {
    errors.push(`Project '${pid}' has invalid stage '${String(project.stage ?? "")}'`);
  }
  const plainSummary =
    typeof project.plain_english_summary === "string"
      ? project.plain_english_summary.trim()
      : "";
  if (plainSummary.length < 25 || plainSummary.length > 450) {
    errors.push(
      `Project '${pid}' plain_english_summary must be 25-450 characters (got ${plainSummary.length})`
    );
  }
  if (!Number.isInteger(Number(project.estimated_hours)) || Number(project.estimated_hours) <= 0) {
    errors.push(`Project '${pid}' estimated_hours must be > 0`);
  }
  if (!VALID_RUNTIME_TIERS.has(String(project.runtime_tier ?? ""))) {
    errors.push(`Project '${pid}' has invalid runtime_tier '${String(project.runtime_tier ?? "")}'`);
  }
  if (
    !Array.isArray(project.stack) ||
    project.stack.length === 0 ||
    project.stack.some((s) => typeof s !== "string" || !s.trim())
  ) {
    errors.push(`Project '${pid}' stack must contain at least 1 entry`);
  }
  if (typeof project.first_pass !== "string" || project.first_pass.trim().length < 15) {
    errors.push(`Project '${pid}' first_pass must be at least 15 characters`);
  }
  if (typeof project.final_capstone !== "string" || project.final_capstone.trim().length < 15) {
    errors.push(`Project '${pid}' final_capstone must be at least 15 characters`);
  }
  if (!Array.isArray(project.read_and_investigate) || project.read_and_investigate.length === 0) {
    errors.push(`Project '${pid}' read_and_investigate must contain at least 1 item`);
  } else {
    for (let idx = 0; idx < project.read_and_investigate.length; idx++) {
      const riRaw = project.read_and_investigate[idx] as unknown;
      if (!riRaw || typeof riRaw !== "object" || Array.isArray(riRaw)) {
        errors.push(`Project '${pid}' read_and_investigate[${idx}] must be an object`);
        continue;
      }
      const ri = riRaw as Record<string, unknown>;
      if (typeof ri.repo !== "string" || ri.repo.trim().length < 3) {
        errors.push(`Project '${pid}' read_and_investigate[${idx}] repo must be >= 3 chars`);
      }
      if (typeof ri.url !== "string" || !isValidHttpUrl(ri.url)) {
        errors.push(`Project '${pid}' read_and_investigate[${idx}] url is invalid`);
      }
      if (
        !Array.isArray(ri.target_paths) ||
        ri.target_paths.length === 0 ||
        ri.target_paths.some((tp) => typeof tp !== "string" || !tp.trim())
      ) {
        errors.push(`Project '${pid}' read_and_investigate[${idx}] must list non-empty target_paths`);
      }
      if (typeof ri.focus_question !== "string" || ri.focus_question.trim().length < 15) {
        errors.push(`Project '${pid}' read_and_investigate[${idx}] focus_question must be >= 15 chars`);
      }
    }
  }
  if (typeof project.overview_md !== "string" || !project.overview_md.trim()) {
    errors.push(`Project '${pid}' overview_md cannot be empty`);
  }
  if (project.license !== "CC-BY-4.0") {
    errors.push(`Project '${pid}' license must be 'CC-BY-4.0'`);
  }
  if (requireThreeExercises) {
    if (!Array.isArray(project.exercises) || project.exercises.length < 3) {
      errors.push(`Project '${pid}' must contain at least 3 exercises`);
    } else if (new Set(project.exercises).size !== project.exercises.length) {
      errors.push(`Project '${pid}' exercises list contains duplicates`);
    }
  }
  checkProseText(
    `${typeof project.title === "string" ? project.title : ""} ${plainSummary} ${
      typeof project.first_pass === "string" ? project.first_pass : ""
    } ${typeof project.final_capstone === "string" ? project.final_capstone : ""} ${
      typeof project.overview_md === "string" ? project.overview_md : ""
    }`,
    `project '${pid}'`,
    errors
  );
}

function validateExerciseEntity(
  exercise: Partial<AdminExercise>,
  projectIds: Set<string>,
  conceptIds: Set<string>,
  errors: string[]
): void {
  const exId = typeof exercise.id === "string" ? exercise.id : "";
  const slug = typeof exercise.slug === "string" ? exercise.slug : "";
  const pid = typeof exercise.project_id === "string" ? exercise.project_id : "";

  if (!EXERCISE_ID_RE.test(exId)) {
    errors.push(`Exercise id '${exId}' must match '<project-slug>/<exercise-slug>'`);
  }
  if (!SLUG_RE.test(slug)) {
    errors.push(`Exercise slug '${slug}' must be a lowercase kebab-case slug`);
  }
  if (pid && slug && exId !== `${pid}/${slug}`) {
    errors.push(`Exercise id '${exId}' must equal '${pid}/${slug}'`);
  }
  if (!projectIds.has(pid)) {
    errors.push(`Exercise '${exId}' references unknown project_id '${pid}'`);
  }
  if (typeof exercise.title !== "string" || exercise.title.trim().length < 3) {
    errors.push(`Exercise '${exId}' title must be at least 3 characters`);
  }
  if (!Number.isInteger(Number(exercise.order)) || Number(exercise.order) < 1) {
    errors.push(`Exercise '${exId}' order must be >= 1`);
  }
  if (!VALID_STAGES.has(String(exercise.stage ?? ""))) {
    errors.push(`Exercise '${exId}' has invalid stage '${String(exercise.stage ?? "")}'`);
  }
  validateLaymanSteps(exercise.layman_steps, `Exercise '${exId}'`, false, errors);
  if (!Number.isInteger(Number(exercise.estimated_minutes)) || Number(exercise.estimated_minutes) <= 0) {
    errors.push(`Exercise '${exId}' estimated_minutes must be > 0`);
  }
  if (!VALID_RUNTIME_TIERS.has(String(exercise.runtime_tier ?? ""))) {
    errors.push(`Exercise '${exId}' has invalid runtime_tier '${String(exercise.runtime_tier ?? "")}'`);
  }
  if (!Array.isArray(exercise.concepts) || exercise.concepts.length < 3 || exercise.concepts.length > 5) {
    errors.push(`Exercise '${exId}' must reference 3-5 concepts`);
  } else {
    if (new Set(exercise.concepts).size !== exercise.concepts.length) {
      errors.push(`Exercise '${exId}' concepts list contains duplicates`);
    }
    for (const cid of exercise.concepts) {
      if (typeof cid !== "string" || !conceptIds.has(cid)) {
        errors.push(`Exercise '${exId}' references unknown concept '${String(cid)}'`);
      }
    }
  }
  if (!Array.isArray(exercise.try_first) || exercise.try_first.length < 1 || exercise.try_first.length > 3) {
    errors.push(`Exercise '${exId}' try_first must contain 1-3 items`);
  }
  if (!Array.isArray(exercise.scope_guardrails) || exercise.scope_guardrails.length < 1) {
    errors.push(`Exercise '${exId}' scope_guardrails must contain at least 1 item`);
  }
  const spec = exercise.verification_spec as unknown;
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    errors.push(`Exercise '${exId}' verification_spec is incomplete or invalid`);
  } else {
    const specObj = spec as Record<string, unknown>;
    if (
      !VALID_VERIFICATION_MODES.has(String(specObj.mode ?? "")) ||
      typeof specObj.command !== "string" ||
      specObj.command.trim().length < 3 ||
      !Array.isArray(specObj.rubric) ||
      specObj.rubric.length < 1 ||
      specObj.rubric.some((r) => typeof r !== "string" || !r.trim())
    ) {
      errors.push(`Exercise '${exId}' verification_spec is incomplete or invalid`);
    }
  }

  const starterList = Array.isArray(exercise.starter_file_contents)
    ? exercise.starter_file_contents
        .filter((f): f is ExerciseFileContent => Boolean(f && typeof f === "object" && typeof f.path === "string"))
        .map((f) => f.path)
    : Array.isArray(exercise.starter_files)
      ? exercise.starter_files
      : [];
  const testList = Array.isArray(exercise.test_file_contents)
    ? exercise.test_file_contents
        .filter((f): f is ExerciseFileContent => Boolean(f && typeof f === "object" && typeof f.path === "string"))
        .map((f) => f.path)
    : Array.isArray(exercise.test_files)
      ? exercise.test_files
      : [];
  if (starterList.length < 1) {
    errors.push(`Exercise '${exId}' must define at least 1 starter file`);
  }
  for (const rel of starterList) {
    if (!isSafeRelativeFilePath(rel)) {
      errors.push(`Invalid starter file path '${String(rel)}' in exercise '${exId}'`);
    }
  }
  if (testList.length < 1) {
    errors.push(`Exercise '${exId}' must define at least 1 test file`);
  }
  for (const rel of testList) {
    if (!isSafeRelativeFilePath(rel)) {
      errors.push(`Invalid test file path '${String(rel)}' in exercise '${exId}'`);
    }
  }
  if (typeof exercise.prompt_md !== "string" || !exercise.prompt_md.trim()) {
    errors.push(`Exercise '${exId}' prompt_md cannot be empty`);
  }
  if (exercise.license !== "CC-BY-4.0") {
    errors.push(`Exercise '${exId}' license must be 'CC-BY-4.0'`);
  }
  checkProseText(
    `${typeof exercise.title === "string" ? exercise.title : ""} ${
      typeof exercise.prompt_md === "string" ? exercise.prompt_md : ""
    }`,
    `exercise '${exId}'`,
    errors
  );
}

export function validateCurriculumSnapshot(
  snapshot: Pick<
    CurriculumSnapshot,
    "tracks" | "projects" | "exercises" | "concepts" | "sources"
  >
): CurriculumValidationResult {
  const errors: string[] = [];

  // 1. Sources
  const sourceIds = new Set<string>();
  for (const src of snapshot.sources) {
    if (sourceIds.has(src.id)) {
      errors.push(`Duplicate source id '${src.id}'`);
    } else {
      sourceIds.add(src.id);
    }
    validateSourceEntity(src, errors);
  }

  // 2. Concepts
  const conceptIds = new Set<string>();
  const globalQuizIds = new Map<string, string>();
  for (const concept of snapshot.concepts) {
    if (conceptIds.has(concept.id)) {
      errors.push(`Duplicate concept id '${concept.id}'`);
    } else {
      conceptIds.add(concept.id);
    }
    validateConceptEntity(concept, sourceIds, errors);
    for (const q of concept.quiz ?? []) {
      const existingOwner = globalQuizIds.get(q.id);
      if (existingOwner && existingOwner !== concept.id) {
        errors.push(
          `Duplicate quiz item id '${q.id}' across '${existingOwner}' and '${concept.id}'`
        );
      } else {
        globalQuizIds.set(q.id, concept.id);
      }
    }
  }

  // 3. Tracks + DAG
  const tracksById = new Map<string, AdminTrack>();
  const trackNumbers = new Map<string, string>();
  for (const track of snapshot.tracks) {
    if (tracksById.has(track.id)) {
      errors.push(`Duplicate track id '${track.id}'`);
    } else {
      tracksById.set(track.id, track);
    }
    const prev = trackNumbers.get(track.number);
    if (prev && prev !== track.id) {
      errors.push(`Duplicate track number '${track.number}' on '${prev}' and '${track.id}'`);
    } else {
      trackNumbers.set(track.number, track.id);
    }
    validateTrackEntity(track, errors, true);
  }

  const trackGraph = new Map<string, string[]>();
  for (const track of snapshot.tracks) {
    trackGraph.set(track.id, track.builds_on_tracks ?? []);
    for (const dep of track.builds_on_tracks ?? []) {
      if (dep === track.id) {
        errors.push(`Track '${track.id}' cannot depend on itself`);
      } else if (!tracksById.has(dep)) {
        errors.push(`Track '${track.id}' builds_on_tracks unknown track '${dep}'`);
      }
    }
  }
  errors.push(...detectDagCycles(trackGraph, "Track"));

  // 4. Projects + DAG
  const projectsById = new Map<string, AdminProject>();
  for (const proj of snapshot.projects) {
    if (projectsById.has(proj.id)) {
      errors.push(`Duplicate project id '${proj.id}'`);
    } else {
      projectsById.set(proj.id, proj);
    }
    validateProjectEntity(proj, tracksById, errors, true);
  }

  const projectGraph = new Map<string, string[]>();
  for (const proj of snapshot.projects) {
    projectGraph.set(proj.id, proj.builds_on ?? []);
    const projRank = STAGE_RANK[proj.stage] ?? 2;
    for (const dep of proj.builds_on ?? []) {
      if (dep === proj.id) {
        errors.push(`Project '${proj.id}' cannot depend on itself`);
      } else if (!projectsById.has(dep)) {
        errors.push(`Project '${proj.id}' builds_on unknown project '${dep}'`);
      } else {
        const depProj = projectsById.get(dep)!;
        const depRank = STAGE_RANK[depProj.stage] ?? 2;
        if (depRank > projRank) {
          errors.push(
            `Project '${proj.id}' (stage '${proj.stage}') cannot build on higher-stage project '${dep}' (stage '${depProj.stage}')`
          );
        }
      }
    }
  }
  errors.push(...detectDagCycles(projectGraph, "Project"));

  // Track <-> project membership check
  for (const track of snapshot.tracks) {
    if (track.status === "active") {
      for (const pid of track.projects ?? []) {
        const proj = projectsById.get(pid);
        if (!proj) {
          errors.push(`Track '${track.id}' references missing project '${pid}'`);
        } else if (proj.track_id !== track.id) {
          errors.push(`Project '${pid}' track_id '${proj.track_id}' mismatches track '${track.id}'`);
        }
      }
    }
  }

  // 5. Exercises
  const projectIds = new Set(projectsById.keys());
  const exercisesByProject = new Map<string, AdminExercise[]>();
  const seenExerciseIds = new Set<string>();
  for (const ex of snapshot.exercises) {
    if (seenExerciseIds.has(ex.id)) {
      errors.push(`Duplicate exercise id '${ex.id}'`);
    } else {
      seenExerciseIds.add(ex.id);
    }
    validateExerciseEntity(ex, projectIds, conceptIds, errors);
    const list = exercisesByProject.get(ex.project_id) ?? [];
    list.push(ex);
    exercisesByProject.set(ex.project_id, list);
  }

  for (const proj of snapshot.projects) {
    const exList = exercisesByProject.get(proj.id) ?? [];
    const orders = exList.map((e) => e.order).sort((a, b) => a - b);
    const expectedOrders = Array.from({ length: exList.length }, (_, i) => i + 1);
    if (
      exList.length > 0 &&
      (orders.length !== expectedOrders.length ||
        orders.some((val, idx) => val !== expectedOrders[idx]))
    ) {
      errors.push(
        `Project '${proj.id}' exercise order numbers must be sequential [${expectedOrders.join(
          ", "
        )}], got [${orders.join(", ")}]`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    stats: {
      tracks: snapshot.tracks.length,
      projects: snapshot.projects.length,
      exercises: snapshot.exercises.length,
      concepts: snapshot.concepts.length,
      sources: snapshot.sources.length,
    },
  };
}

export function validateEntityWrite(
  snapshot: CurriculumSnapshot,
  entity: CurriculumEntityKind,
  data: unknown,
  mode: "create" | "update"
): EntityValidationResult {
  if (!data || typeof data !== "object") {
    return { ok: false, status: 400, errors: ["Entity payload must be an object"] };
  }

  const errors: string[] = [];

  if (entity === "source") {
    const item = data as Partial<AdminSource>;
    const id = String(item.id ?? "");
    const exists = snapshot.sources.some((s) => s.id === id);
    if (mode === "create" && exists) {
      return { ok: false, status: 409, errors: [`Source '${id}' already exists`] };
    }
    if (mode === "update" && !exists) {
      return { ok: false, status: 404, errors: [`Source '${id}' not found`] };
    }
    validateSourceEntity(item, errors);
    return { ok: errors.length === 0, status: errors.length === 0 ? 200 : 400, errors };
  }

  if (entity === "concept") {
    const item = data as Partial<AdminConcept>;
    const id = String(item.id ?? "");
    const exists = snapshot.concepts.some((c) => c.id === id);
    if (mode === "create" && exists) {
      return { ok: false, status: 409, errors: [`Concept '${id}' already exists`] };
    }
    if (mode === "update" && !exists) {
      return { ok: false, status: 404, errors: [`Concept '${id}' not found`] };
    }
    const sourceIds = new Set(snapshot.sources.map((s) => s.id));
    validateConceptEntity(item, sourceIds, errors);

    // Check global quiz item ID uniqueness across other concepts
    if (Array.isArray(item.quiz)) {
      for (const qRaw of item.quiz as unknown[]) {
        if (!qRaw || typeof qRaw !== "object" || Array.isArray(qRaw)) {
          continue;
        }
        const qid = (qRaw as Record<string, unknown>).id;
        if (typeof qid !== "string" || !qid) {
          continue;
        }
        const conflictingConcept = snapshot.concepts.find(
          (c) => c.id !== id && c.quiz.some((existingQ) => existingQ.id === qid)
        );
        if (conflictingConcept) {
          return {
            ok: false,
            status: 409,
            errors: [
              `Quiz item id '${qid}' is already used by concept '${conflictingConcept.id}'`,
            ],
          };
        }
      }
    }
    return { ok: errors.length === 0, status: errors.length === 0 ? 200 : 400, errors };
  }

  if (entity === "track") {
    const item = data as Partial<AdminTrack>;
    const id = String(item.id ?? "");
    const exists = snapshot.tracks.some((t) => t.id === id);
    if (mode === "create" && exists) {
      return { ok: false, status: 409, errors: [`Track '${id}' already exists`] };
    }
    if (mode === "update" && !exists) {
      return { ok: false, status: 404, errors: [`Track '${id}' not found`] };
    }
    const dupNum = snapshot.tracks.find(
      (t) => t.id !== id && t.number === String(item.number ?? "")
    );
    if (dupNum) {
      return {
        ok: false,
        status: 409,
        errors: [`Track number '${item.number}' is already used by '${dupNum.id}'`],
      };
    }

    if (item.status === "metadata_only") {
      const referencingProjects = snapshot.projects
        .filter((p) => p.track_id === id)
        .map((p) => p.id);
      if (referencingProjects.length > 0) {
        return {
          ok: false,
          status: 409,
          errors: [
            `Cannot downgrade track '${id}' to metadata_only while projects reference it: ${referencingProjects.join(
              ", "
            )}`,
          ],
        };
      }
    }

    validateTrackEntity(item, errors, false);
    const trackIds = new Set(snapshot.tracks.map((t) => t.id));
    trackIds.add(id);
    const buildsOnTracks = Array.isArray(item.builds_on_tracks)
      ? item.builds_on_tracks
      : [];
    for (const dep of buildsOnTracks) {
      if (typeof dep !== "string") {
        errors.push(`Track '${id}' builds_on_tracks entries must be strings`);
      } else if (dep === id) {
        errors.push(`Track '${id}' cannot depend on itself`);
      } else if (!trackIds.has(dep)) {
        errors.push(`Track '${id}' builds_on_tracks unknown track '${dep}'`);
      }
    }

    const graph = new Map<string, string[]>();
    for (const t of snapshot.tracks) {
      graph.set(t.id, t.id === id ? buildsOnTracks : t.builds_on_tracks);
    }
    if (!graph.has(id)) {
      graph.set(id, buildsOnTracks);
    }
    const cycleErrors = detectDagCycles(graph, "Track");
    if (cycleErrors.length > 0) {
      return { ok: false, status: 400, errors: [...errors, ...cycleErrors] };
    }

    return { ok: errors.length === 0, status: errors.length === 0 ? 200 : 400, errors };
  }

  if (entity === "project") {
    const item = data as Partial<AdminProject>;
    const id = String(item.id ?? "");
    const exists = snapshot.projects.some((p) => p.id === id);
    if (mode === "create" && exists) {
      return { ok: false, status: 409, errors: [`Project '${id}' already exists`] };
    }
    if (mode === "update" && !exists) {
      return { ok: false, status: 404, errors: [`Project '${id}' not found`] };
    }

    const tracksById = new Map(snapshot.tracks.map((t) => [t.id, t]));
    validateProjectEntity(item, tracksById, errors, false);

    const projectsById = new Map(snapshot.projects.map((p) => [p.id, p]));
    const projectIds = new Set(projectsById.keys());
    projectIds.add(id);
    const projRank =
      item.stage && VALID_STAGES.has(item.stage)
        ? STAGE_RANK[item.stage]
        : 2;
    for (const dep of item.builds_on ?? []) {
      if (dep === id) {
        errors.push(`Project '${id}' cannot depend on itself`);
      } else if (!projectIds.has(dep)) {
        errors.push(`Project '${id}' builds_on unknown project '${dep}'`);
      } else {
        const depProj = projectsById.get(dep);
        if (depProj && STAGE_RANK[depProj.stage] > projRank) {
          errors.push(
            `Project '${id}' (stage '${String(item.stage)}') cannot build on higher-stage project '${dep}' (stage '${depProj.stage}')`
          );
        }
      }
    }
    if (mode === "update" && item.stage && VALID_STAGES.has(item.stage)) {
      for (const other of snapshot.projects) {
        if (other.id !== id && other.builds_on.includes(id)) {
          if (STAGE_RANK[other.stage] < projRank) {
            errors.push(
              `Project '${id}' cannot change to stage '${item.stage}' because lower-stage project '${other.id}' (stage '${other.stage}') builds on it`
            );
          }
        }
      }
    }

    const graph = new Map<string, string[]>();
    for (const p of snapshot.projects) {
      graph.set(p.id, p.id === id ? item.builds_on ?? [] : p.builds_on);
    }
    if (!graph.has(id)) {
      graph.set(id, item.builds_on ?? []);
    }
    const cycleErrors = detectDagCycles(graph, "Project");
    if (cycleErrors.length > 0) {
      return { ok: false, status: 400, errors: [...errors, ...cycleErrors] };
    }

    return { ok: errors.length === 0, status: errors.length === 0 ? 200 : 400, errors };
  }

  if (entity === "exercise") {
    const item = data as Partial<AdminExercise>;
    const id = String(item.id ?? "");
    const exists = snapshot.exercises.some((e) => e.id === id);
    if (mode === "create" && exists) {
      return { ok: false, status: 409, errors: [`Exercise '${id}' already exists`] };
    }
    if (mode === "update" && !exists) {
      return { ok: false, status: 404, errors: [`Exercise '${id}' not found`] };
    }

    const slugConflict = snapshot.exercises.find(
      (e) =>
        e.id !== id &&
        e.project_id === item.project_id &&
        e.slug === item.slug
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 409,
        errors: [
          `Exercise slug '${item.slug}' is already used in project '${item.project_id}'`,
        ],
      };
    }

    const orderConflict = snapshot.exercises.find(
      (e) =>
        e.id !== id &&
        e.project_id === item.project_id &&
        e.order === Number(item.order)
    );
    if (orderConflict) {
      return {
        ok: false,
        status: 409,
        errors: [
          `Exercise order ${String(item.order)} is already used in project '${item.project_id}' by '${orderConflict.id}'`,
        ],
      };
    }

    const projectIds = new Set(snapshot.projects.map((p) => p.id));
    const conceptIds = new Set(snapshot.concepts.map((c) => c.id));
    validateExerciseEntity(item, projectIds, conceptIds, errors);
    return { ok: errors.length === 0, status: errors.length === 0 ? 200 : 400, errors };
  }

  return { ok: false, status: 400, errors: [`Unsupported entity '${String(entity)}'`] };
}

export function validateEntityDelete(
  snapshot: CurriculumSnapshot,
  entity: CurriculumEntityKind,
  id: string
): EntityValidationResult {
  if (!id || !id.trim()) {
    return { ok: false, status: 400, errors: ["Missing entity id"] };
  }

  if (entity === "source") {
    if (!snapshot.sources.some((s) => s.id === id)) {
      return { ok: false, status: 404, errors: [`Source '${id}' not found`] };
    }
    const refs = snapshot.concepts
      .filter((c) => c.sources.some((ref) => ref.source_id === id))
      .map((c) => c.id);
    if (refs.length > 0) {
      return {
        ok: false,
        status: 409,
        errors: [`Cannot delete source '${id}'; referenced by concepts: ${refs.join(", ")}`],
      };
    }
    return { ok: true, status: 200, errors: [] };
  }

  if (entity === "concept") {
    if (!snapshot.concepts.some((c) => c.id === id)) {
      return { ok: false, status: 404, errors: [`Concept '${id}' not found`] };
    }
    const refs = snapshot.exercises
      .filter((e) => e.concepts.includes(id))
      .map((e) => e.id);
    if (refs.length > 0) {
      return {
        ok: false,
        status: 409,
        errors: [`Cannot delete concept '${id}'; referenced by exercises: ${refs.join(", ")}`],
      };
    }
    return { ok: true, status: 200, errors: [] };
  }

  if (entity === "track") {
    if (!snapshot.tracks.some((t) => t.id === id)) {
      return { ok: false, status: 404, errors: [`Track '${id}' not found`] };
    }
    const projRefs = snapshot.projects
      .filter((p) => p.track_id === id)
      .map((p) => p.id);
    const trackRefs = snapshot.tracks
      .filter((t) => t.id !== id && t.builds_on_tracks.includes(id))
      .map((t) => t.id);
    if (projRefs.length > 0 || trackRefs.length > 0) {
      const parts: string[] = [];
      if (projRefs.length > 0) parts.push(`projects: ${projRefs.join(", ")}`);
      if (trackRefs.length > 0) parts.push(`dependent tracks: ${trackRefs.join(", ")}`);
      return {
        ok: false,
        status: 409,
        errors: [`Cannot delete track '${id}'; referenced by ${parts.join("; ")}`],
      };
    }
    return { ok: true, status: 200, errors: [] };
  }

  if (entity === "project") {
    if (!snapshot.projects.some((p) => p.id === id)) {
      return { ok: false, status: 404, errors: [`Project '${id}' not found`] };
    }
    const exRefs = snapshot.exercises
      .filter((e) => e.project_id === id)
      .map((e) => e.id);
    const depRefs = snapshot.projects
      .filter((p) => p.id !== id && p.builds_on.includes(id))
      .map((p) => p.id);
    if (exRefs.length > 0 || depRefs.length > 0) {
      const parts: string[] = [];
      if (exRefs.length > 0) parts.push(`exercises: ${exRefs.join(", ")}`);
      if (depRefs.length > 0) parts.push(`dependent projects: ${depRefs.join(", ")}`);
      return {
        ok: false,
        status: 409,
        errors: [`Cannot delete project '${id}'; referenced by ${parts.join("; ")}`],
      };
    }
    return { ok: true, status: 200, errors: [] };
  }

  if (entity === "exercise") {
    if (!snapshot.exercises.some((e) => e.id === id)) {
      return { ok: false, status: 404, errors: [`Exercise '${id}' not found`] };
    }
    return { ok: true, status: 200, errors: [] };
  }

  return { ok: false, status: 400, errors: [`Unsupported entity '${String(entity)}'`] };
}

function sqlLiteral(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  return `'${String(value).replace(/\0/g, "").replace(/'/g, "''")}'`;
}

export function serializeSnapshotToSql(
  snapshot: CurriculumSnapshot,
  timestamp = new Date().toISOString()
): string {
  const lines: string[] = [
    "-- ShipMap Curriculum SQL Export",
    "PRAGMA foreign_keys = ON;",
    "",
  ];

  for (const s of [...snapshot.sources].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(
      `INSERT INTO sources (id, type, title, authors_json, year, isbn, publisher, url, updated_at) VALUES (${[
        sqlLiteral(s.id),
        sqlLiteral(s.type),
        sqlLiteral(s.title),
        sqlLiteral(JSON.stringify(s.authors)),
        sqlLiteral(s.year),
        sqlLiteral(s.isbn ?? null),
        sqlLiteral(s.publisher ?? null),
        sqlLiteral(s.url),
        sqlLiteral(s.updated_at ?? timestamp),
      ].join(", ")}) ON CONFLICT(id) DO UPDATE SET type=excluded.type, title=excluded.title, authors_json=excluded.authors_json, year=excluded.year, isbn=excluded.isbn, publisher=excluded.publisher, url=excluded.url, updated_at=excluded.updated_at;`
    );
  }

  lines.push("");
  for (const c of [...snapshot.concepts].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(
      `INSERT INTO concepts (id, title, definition, layman_steps_json, tags_json, sources_json, quiz_json, license, updated_at) VALUES (${[
        sqlLiteral(c.id),
        sqlLiteral(c.title),
        sqlLiteral(c.definition),
        sqlLiteral(JSON.stringify(c.layman_steps ?? [])),
        sqlLiteral(JSON.stringify(c.tags)),
        sqlLiteral(JSON.stringify(c.sources)),
        sqlLiteral(JSON.stringify(c.quiz)),
        sqlLiteral(c.license),
        sqlLiteral(c.updated_at ?? timestamp),
      ].join(", ")}) ON CONFLICT(id) DO UPDATE SET title=excluded.title, definition=excluded.definition, layman_steps_json=excluded.layman_steps_json, tags_json=excluded.tags_json, sources_json=excluded.sources_json, quiz_json=excluded.quiz_json, license=excluded.license, updated_at=excluded.updated_at;`
    );
  }

  lines.push("");
  for (const t of [...snapshot.tracks].sort((a, b) => a.number.localeCompare(b.number))) {
    lines.push(
      `INSERT INTO tracks (id, number, title, tagline, status, core_focus_json, primary_stack_json, builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at) VALUES (${[
        sqlLiteral(t.id),
        sqlLiteral(t.number),
        sqlLiteral(t.title),
        sqlLiteral(t.tagline),
        sqlLiteral(t.status),
        sqlLiteral(JSON.stringify(t.core_focus)),
        sqlLiteral(JSON.stringify(t.primary_stack)),
        sqlLiteral(JSON.stringify(t.builds_on_tracks)),
        sqlLiteral(JSON.stringify(t.planned_projects)),
        sqlLiteral(t.license),
        sqlLiteral(t.sort_order ?? (Number.parseInt(t.number, 10) || 0)),
        sqlLiteral(t.updated_at ?? timestamp),
      ].join(", ")}) ON CONFLICT(id) DO UPDATE SET number=excluded.number, title=excluded.title, tagline=excluded.tagline, status=excluded.status, core_focus_json=excluded.core_focus_json, primary_stack_json=excluded.primary_stack_json, builds_on_tracks_json=excluded.builds_on_tracks_json, planned_projects_json=excluded.planned_projects_json, license=excluded.license, sort_order=excluded.sort_order, updated_at=excluded.updated_at;`
    );
  }

  lines.push("");
  for (const p of [...snapshot.projects].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(
      `INSERT INTO projects (id, track_id, title, difficulty, stage, estimated_hours, runtime_tier, stack_json, builds_on_json, first_pass, final_capstone, read_and_investigate_json, overview_md, plain_english_summary, license, sort_order, updated_at) VALUES (${[
        sqlLiteral(p.id),
        sqlLiteral(p.track_id),
        sqlLiteral(p.title),
        sqlLiteral(p.difficulty),
        sqlLiteral(p.stage),
        sqlLiteral(p.estimated_hours),
        sqlLiteral(p.runtime_tier),
        sqlLiteral(JSON.stringify(p.stack)),
        sqlLiteral(JSON.stringify(p.builds_on)),
        sqlLiteral(p.first_pass),
        sqlLiteral(p.final_capstone),
        sqlLiteral(JSON.stringify(p.read_and_investigate)),
        sqlLiteral(p.overview_md),
        sqlLiteral(p.plain_english_summary ?? ""),
        sqlLiteral(p.license),
        sqlLiteral(p.sort_order ?? 0),
        sqlLiteral(p.updated_at ?? timestamp),
      ].join(", ")}) ON CONFLICT(id) DO UPDATE SET track_id=excluded.track_id, title=excluded.title, difficulty=excluded.difficulty, stage=excluded.stage, estimated_hours=excluded.estimated_hours, runtime_tier=excluded.runtime_tier, stack_json=excluded.stack_json, builds_on_json=excluded.builds_on_json, first_pass=excluded.first_pass, final_capstone=excluded.final_capstone, read_and_investigate_json=excluded.read_and_investigate_json, overview_md=excluded.overview_md, plain_english_summary=excluded.plain_english_summary, license=excluded.license, sort_order=excluded.sort_order, updated_at=excluded.updated_at;`
    );
  }

  lines.push("");
  for (const e of [...snapshot.exercises].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(
      `INSERT INTO exercises (id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier, concepts_json, try_first_json, scope_guardrails_json, verification_spec_json, starter_files_json, test_files_json, prompt_md, layman_steps_json, license, updated_at) VALUES (${[
        sqlLiteral(e.id),
        sqlLiteral(e.project_id),
        sqlLiteral(e.slug),
        sqlLiteral(e.title),
        sqlLiteral(e.order),
        sqlLiteral(e.stage),
        sqlLiteral(e.estimated_minutes),
        sqlLiteral(e.runtime_tier),
        sqlLiteral(JSON.stringify(e.concepts)),
        sqlLiteral(JSON.stringify(e.try_first)),
        sqlLiteral(JSON.stringify(e.scope_guardrails)),
        sqlLiteral(JSON.stringify(e.verification_spec)),
        sqlLiteral(JSON.stringify(e.starter_file_contents)),
        sqlLiteral(JSON.stringify(e.test_file_contents)),
        sqlLiteral(e.prompt_md),
        sqlLiteral(JSON.stringify(e.layman_steps ?? [])),
        sqlLiteral(e.license),
        sqlLiteral(e.updated_at ?? timestamp),
      ].join(", ")}) ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id, slug=excluded.slug, title=excluded.title, order_num=excluded.order_num, stage=excluded.stage, estimated_minutes=excluded.estimated_minutes, runtime_tier=excluded.runtime_tier, concepts_json=excluded.concepts_json, try_first_json=excluded.try_first_json, scope_guardrails_json=excluded.scope_guardrails_json, verification_spec_json=excluded.verification_spec_json, starter_files_json=excluded.starter_files_json, test_files_json=excluded.test_files_json, prompt_md=excluded.prompt_md, layman_steps_json=excluded.layman_steps_json, license=excluded.license, updated_at=excluded.updated_at;`
    );
  }

  lines.push("");
  return lines.join("\n");
}
