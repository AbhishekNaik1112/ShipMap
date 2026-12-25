import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { marked } from "marked";
import type {
  Concept,
  CurriculumData,
  Exercise,
  Project,
  SourceEntry,
  Track,
} from "./types";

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
    .map((f) => readYaml<Concept>(path.join(conceptsDir, f)));

  // Tracks
  const tracksDir = path.join(contentDir, "tracks");
  const tracks: Track[] = fs
    .readdirSync(tracksDir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => readYaml<Track>(path.join(tracksDir, f)))
    .sort((a, b) => a.number.localeCompare(b.number));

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
      Omit<Project, "overview_md" | "overview_html" | "overview_summary">
    >(path.join(pDir, "project.yaml"));
    const overviewMd = fs
      .readFileSync(path.join(pDir, "overview.md"), "utf-8")
      .trim();

    projects.push({
      ...rawProject,
      builds_on: rawProject.builds_on ?? [],
      overview_md: overviewMd,
      overview_html: renderMarkdown(overviewMd),
      overview_summary: extractSummary(overviewMd),
    });

    for (const exSlug of rawProject.exercises) {
      const exDir = path.join(pDir, "exercises", exSlug);
      const rawEx = readYaml<
        Omit<Exercise, "project_id" | "prompt_md" | "prompt_html" | "prompt_summary">
      >(path.join(exDir, "exercise.yaml"));
      const promptMd = fs
        .readFileSync(path.join(exDir, "prompt.md"), "utf-8")
        .trim();

      exercises.push({
        ...rawEx,
        project_id: rawProject.id,
        prompt_md: promptMd,
        prompt_html: renderMarkdown(promptMd),
        prompt_summary: extractSummary(promptMd),
      });
    }
  }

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
