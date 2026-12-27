import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { marked } from "marked";
import type {
  Concept,
  CurriculumData,
  CurriculumStage,
  Exercise,
  LaymanStep,
  Project,
  ProjectDifficulty,
  SourceEntry,
  Track,
} from "./types";

const STAGE_RANK: Record<CurriculumStage, number> = {
  first_principles: 0,
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};

export function resolveCurriculumStage(
  difficulty: ProjectDifficulty,
  explicitStage?: unknown
): CurriculumStage {
  if (
    explicitStage === "first_principles" ||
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

export function normalizeLaymanSteps(raw: unknown): LaymanStep[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const steps: LaymanStep[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim() : "";
      const explanation =
        typeof obj.explanation === "string" ? obj.explanation.trim() : "";
      const analogy =
        typeof obj.analogy === "string" ? obj.analogy.trim() : "";
      if (analogy.length > 0) {
        steps.push({ title, explanation, analogy });
      } else {
        steps.push({ title, explanation });
      }
    } else if (typeof item === "string") {
      const text = item.trim();
      if (text.length > 0) {
        steps.push({ title: text.slice(0, 120), explanation: text });
      }
    }
  }
  return steps;
}

function resolveContentDir(): string {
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
  throw new Error(
    `Unable to locate ShipMap content directory. Checked SHIPMAP_CONTENT_DIR, ${fromAppsWeb}, and ${fromRepoRoot}.`
  );
}

function readYaml<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, "utf-8");
  return yaml.load(raw) as T;
}

function renderMarkdown(md: string): string {
  const parsed = marked.parse(md, { async: false, gfm: true, breaks: false });
  return typeof parsed === "string" ? parsed : "";
}

function extractSummary(md: string): string {
  const lines = md
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith("-") && !line.startsWith("*"));
  const first = lines[0] ?? "";
  return first.replace(/`([^`]+)`/g, "$1").slice(0, 260);
}

let cachedCurriculum: CurriculumData | null = null;

export function getCurriculum(): CurriculumData {
  if (cachedCurriculum) {
    return cachedCurriculum;
  }

  const contentDir = resolveContentDir();

  // Sources
  const booksYaml = readYaml<{ sources: SourceEntry[] }>(
    path.join(contentDir, "sources", "books.yaml")
  );
  const sources = [...(booksYaml.sources ?? [])].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  // Concepts
  const conceptsDir = path.join(contentDir, "concepts");
  const concepts: Concept[] = fs
    .readdirSync(conceptsDir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => {
      const raw = readYaml<Omit<Concept, "layman_steps"> & { layman_steps?: unknown }>(
        path.join(conceptsDir, f)
      );
      return {
        ...raw,
        layman_steps: normalizeLaymanSteps(raw.layman_steps),
      };
    });

  // Tracks
  const tracksDir = path.join(contentDir, "tracks");
  const tracks: Track[] = fs
    .readdirSync(tracksDir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => readYaml<Track>(path.join(tracksDir, f)))
    .sort((a, b) => a.number.localeCompare(b.number));

  const trackNumberById = new Map<string, number>();
  const trackProjectPosById = new Map<string, number>();
  for (const track of tracks) {
    trackNumberById.set(track.id, Number.parseInt(track.number, 10) || 0);
    (track.projects ?? []).forEach((pid, idx) => {
      trackProjectPosById.set(pid, idx);
    });
  }

  // Projects & Exercises
  const projectsDir = path.join(contentDir, "projects");
  const projectDirs = fs
    .readdirSync(projectsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const projects: Project[] = [];
  const exercises: Exercise[] = [];

  for (const slug of projectDirs) {
    const pDir = path.join(projectsDir, slug);
    const rawProject = readYaml<
      Omit<
        Project,
        | "stage"
        | "plain_english_summary"
        | "overview_md"
        | "overview_html"
        | "overview_summary"
      > & { stage?: unknown; plain_english_summary?: unknown }
    >(path.join(pDir, "project.yaml"));
    const overviewMd = fs
      .readFileSync(path.join(pDir, "overview.md"), "utf-8")
      .trim();
    const projectStage = resolveCurriculumStage(
      rawProject.difficulty,
      rawProject.stage
    );
    const plainEnglishSummary =
      typeof rawProject.plain_english_summary === "string"
        ? rawProject.plain_english_summary.trim()
        : "";

    projects.push({
      ...rawProject,
      stage: projectStage,
      plain_english_summary: plainEnglishSummary,
      builds_on: rawProject.builds_on ?? [],
      overview_md: overviewMd,
      overview_html: renderMarkdown(overviewMd),
      overview_summary: extractSummary(overviewMd),
    });

    for (const exSlug of rawProject.exercises) {
      const exDir = path.join(pDir, "exercises", exSlug);
      const rawEx = readYaml<
        Omit<
          Exercise,
          | "project_id"
          | "stage"
          | "layman_steps"
          | "prompt_md"
          | "prompt_html"
          | "prompt_summary"
        > & { stage?: unknown; layman_steps?: unknown }
      >(path.join(exDir, "exercise.yaml"));
      const promptMd = fs
        .readFileSync(path.join(exDir, "prompt.md"), "utf-8")
        .trim();

      exercises.push({
        ...rawEx,
        project_id: rawProject.id,
        stage: resolveCurriculumStage(
          rawProject.difficulty,
          rawEx.stage ?? projectStage
        ),
        layman_steps: normalizeLaymanSteps(rawEx.layman_steps),
        prompt_md: promptMd,
        prompt_html: renderMarkdown(promptMd),
        prompt_summary: extractSummary(promptMd),
      });
    }
  }

  projects.sort((a, b) => {
    const trackA = trackNumberById.get(a.track_id) ?? 99;
    const trackB = trackNumberById.get(b.track_id) ?? 99;
    if (trackA !== trackB) return trackA - trackB;

    const stageA = STAGE_RANK[a.stage] ?? 99;
    const stageB = STAGE_RANK[b.stage] ?? 99;
    if (stageA !== stageB) return stageA - stageB;

    const posA = trackProjectPosById.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const posB = trackProjectPosById.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (posA !== posB) return posA - posB;

    return a.id.localeCompare(b.id);
  });

  const projectOrderById = new Map<string, number>();
  projects.forEach((p, idx) => projectOrderById.set(p.id, idx));
  exercises.sort((a, b) => {
    const pa = projectOrderById.get(a.project_id) ?? Number.MAX_SAFE_INTEGER;
    const pb = projectOrderById.get(b.project_id) ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.order - b.order;
  });

  cachedCurriculum = {
    tracks,
    projects,
    exercises,
    concepts,
    sources,
  };

  return cachedCurriculum;
}

export function getTrackById(trackId: string): Track | undefined {
  return getCurriculum().tracks.find((t) => t.id === trackId);
}

export function getProjectById(projectId: string): Project | undefined {
  return getCurriculum().projects.find((p) => p.id === projectId);
}

export function getExercisesForProject(projectId: string): Exercise[] {
  return getCurriculum()
    .exercises.filter((e) => e.project_id === projectId)
    .sort((a, b) => a.order - b.order);
}

export function getConceptById(conceptId: string): Concept | undefined {
  return getCurriculum().concepts.find((c) => c.id === conceptId);
}

export function getSourceById(sourceId: string): SourceEntry | undefined {
  return getCurriculum().sources.find((s) => s.id === sourceId);
}

export function formatRuntimeTier(tier: string): string {
  switch (tier) {
    case "wasm":
      return "In-Browser WASM";
    case "cloud_sandbox":
      return "Cloud Sandbox";
    case "local_cli":
      return "Local CLI";
    default:
      return tier;
  }
}
