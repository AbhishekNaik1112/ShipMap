import path from "node:path";
import { cache } from "react";
import {
  createCurriculumCache,
  type CurriculumCacheStats,
} from "./curriculum-cache";
import {
  loadCurriculumSnapshot,
  type AdminExercise,
  type CurriculumSnapshot,
} from "./curriculum-db";
import { d1Query, isD1Configured, isD1RestConfigured } from "./d1-client";
import { detectLanguage, getRuntimeCapabilities } from "./studio-content";
import type {
  ExerciseStudioBundle,
  RuntimeCapabilities,
  StudioFile,
  StudioProjectIndexEntry,
  StudioSiblingExercise,
} from "./studio-types";
import type {
  Concept,
  CurriculumData,
  Exercise,
  Project,
  RuntimeTier,
  SourceEntry,
  Track,
} from "./types";

interface WatermarkRow {
  tc: number;
  pc: number;
  ec: number;
  cc: number;
  sc: number;
  max_updated_at: string | null;
}

const WATERMARK_SQL = `
SELECT
  (SELECT COUNT(*) FROM tracks) AS tc,
  (SELECT COUNT(*) FROM projects) AS pc,
  (SELECT COUNT(*) FROM exercises) AS ec,
  (SELECT COUNT(*) FROM concepts) AS cc,
  (SELECT COUNT(*) FROM sources) AS sc,
  MAX(ts) AS max_updated_at
FROM (
  SELECT MAX(updated_at) AS ts FROM tracks
  UNION ALL SELECT MAX(updated_at) AS ts FROM projects
  UNION ALL SELECT MAX(updated_at) AS ts FROM exercises
  UNION ALL SELECT MAX(updated_at) AS ts FROM concepts
  UNION ALL SELECT MAX(updated_at) AS ts FROM sources
)
`.trim();

function resolveDbSourceKind(): "d1" | "sqlite" {
  const sqliteConfigured =
    !isD1RestConfigured() &&
    (process.env.SHIPMAP_SQLITE_PATH ?? "").trim().length > 0;
  return sqliteConfigured ? "sqlite" : "d1";
}

function extractSnapshotVersion(snapshot: CurriculumSnapshot): string {
  let maxUpdatedAt = "";
  const lists = [
    snapshot.tracks,
    snapshot.projects,
    snapshot.exercises,
    snapshot.concepts,
    snapshot.sources,
  ];
  for (const list of lists) {
    for (const item of list) {
      if (item.updated_at && item.updated_at > maxUpdatedAt) {
        maxUpdatedAt = item.updated_at;
      }
    }
  }
  return `${snapshot.source}:${snapshot.tracks.length}-${snapshot.projects.length}-${snapshot.exercises.length}-${snapshot.concepts.length}-${snapshot.sources.length}:${maxUpdatedAt}`;
}

async function fetchRemoteWatermark(): Promise<string | null> {
  if (!isD1Configured()) {
    return null;
  }
  const res = await d1Query<WatermarkRow>(WATERMARK_SQL);
  const row = res.results[0];
  if (!row) {
    return null;
  }
  const kind = resolveDbSourceKind();
  const counts = `${Number(row.tc)}-${Number(row.pc)}-${Number(row.ec)}-${Number(row.cc)}-${Number(row.sc)}`;
  return `${kind}:${counts}:${row.max_updated_at ?? ""}`;
}

const curriculumCache = createCurriculumCache<CurriculumSnapshot>({
  loadFull: () => loadCurriculumSnapshot(),
  loadVersion: fetchRemoteWatermark,
  extractVersion: extractSnapshotVersion,
  freshTtlMs: 60_000,
  staleTtlMs: 300_000,
  errorBackoffMs: 10_000,
  jitterRatio: 0.1,
});

export function invalidateCurriculumCache(): void {
  curriculumCache.invalidate({ hard: true });
}

export function getCurriculumCacheStats(): CurriculumCacheStats {
  return curriculumCache.getStats();
}

export function formatRuntimeTier(tier: RuntimeTier): string {
  switch (tier) {
    case "wasm":
      return "Tier 1: Browser WASM";
    case "cloud_sandbox":
      return "Tier 2: Cloud Sandbox";
    case "local_cli":
      return "Tier 3: Local CLI";
    default:
      return tier;
  }
}

/**
 * Per-request React cache deduplication layered over the cross-request
 * singleflight/SWR/watermark cache in curriculum-cache.ts.
 */
export const getLiveCurriculumSnapshot = cache(
  async (): Promise<CurriculumSnapshot> => curriculumCache.get()
);

export async function getLiveCurriculum(): Promise<CurriculumData> {
  const snapshot = await getLiveCurriculumSnapshot();
  return {
    tracks: snapshot.tracks,
    projects: snapshot.projects,
    exercises: snapshot.exercises,
    concepts: snapshot.concepts,
    sources: snapshot.sources,
  };
}

export async function getLiveTrackById(
  trackId: string
): Promise<Track | undefined> {
  const snapshot = await getLiveCurriculumSnapshot();
  return snapshot.tracks.find((t) => t.id === trackId);
}

export async function getLiveProjectById(
  projectId: string
): Promise<Project | undefined> {
  const snapshot = await getLiveCurriculumSnapshot();
  return snapshot.projects.find((p) => p.id === projectId);
}

export async function getLiveConceptById(
  conceptId: string
): Promise<Concept | undefined> {
  const snapshot = await getLiveCurriculumSnapshot();
  return snapshot.concepts.find((c) => c.id === conceptId);
}

export async function getLiveExercisesForProject(
  projectId: string
): Promise<Exercise[]> {
  const snapshot = await getLiveCurriculumSnapshot();
  return snapshot.exercises
    .filter((e) => e.project_id === projectId)
    .sort((a, b) => a.order - b.order);
}

export function buildStudioFilesFromDbExercise(
  exercise: AdminExercise
): StudioFile[] {
  const files: StudioFile[] = [];

  for (const file of exercise.starter_file_contents) {
    const normalizedRel = file.path.replace(/\\/g, "/");
    const name = path.posix.basename(normalizedRel);
    files.push({
      path: `starter/${normalizedRel}`,
      name,
      content: file.content,
      role: "starter",
      readOnly: false,
      language: detectLanguage(name),
    });
  }

  for (const file of exercise.test_file_contents) {
    const normalizedRel = file.path.replace(/\\/g, "/");
    const name = path.posix.basename(normalizedRel);
    files.push({
      path: `tests/${normalizedRel}`,
      name,
      content: file.content,
      role: "test",
      readOnly: true,
      language: detectLanguage(name),
    });
  }

  return files;
}

export async function getLiveExerciseStudioBundle(
  projectId: string,
  exerciseSlug: string
): Promise<ExerciseStudioBundle | null> {
  const snapshot = await getLiveCurriculumSnapshot();
  const project = snapshot.projects.find((p) => p.id === projectId);
  if (!project) {
    return null;
  }

  const track = snapshot.tracks.find((t) => t.id === project.track_id);
  if (!track) {
    return null;
  }

  const projectExercises = snapshot.exercises
    .filter((e) => e.project_id === project.id)
    .sort((a, b) => a.order - b.order);

  const exercise = projectExercises.find((e) => e.slug === exerciseSlug);
  if (!exercise) {
    return null;
  }

  const siblingExercises: StudioSiblingExercise[] = projectExercises.map((e) => ({
    slug: e.slug,
    title: e.title,
    order: e.order,
  }));

  const conceptsById = new Map<string, Concept>(
    snapshot.concepts.map((c) => [c.id, c])
  );
  const concepts: Concept[] = exercise.concepts
    .map((cid) => conceptsById.get(cid))
    .filter((c): c is Concept => Boolean(c));

  const sourcesById: Record<string, SourceEntry> = Object.fromEntries(
    snapshot.sources.map((s) => [s.id, s])
  );
  const allBooks: SourceEntry[] = snapshot.sources.filter(
    (s) => s.type === "book"
  );

  const allProjectsIndex: Record<string, StudioProjectIndexEntry> = {};
  for (const p of snapshot.projects) {
    const firstEx = snapshot.exercises
      .filter((e) => e.project_id === p.id)
      .sort((a, b) => a.order - b.order)[0];
    allProjectsIndex[p.id] = {
      trackId: p.track_id,
      title: p.title,
      firstExerciseSlug: firstEx?.slug ?? p.exercises[0] ?? "",
    };
  }

  const files = buildStudioFilesFromDbExercise(exercise);
  const runtime = getRuntimeCapabilities(project.id, exercise.slug);

  return {
    track,
    project,
    exercise,
    siblingExercises,
    concepts,
    sourcesById,
    allBooks,
    allProjectsIndex,
    files,
    runtime,
  };
}

export async function getLiveStudioIndexEntries(): Promise<
  Array<{
    track: Track;
    project: Project;
    exercise: Exercise;
    runtime: RuntimeCapabilities;
  }>
> {
  const snapshot = await getLiveCurriculumSnapshot();
  const trackMap = new Map(snapshot.tracks.map((t) => [t.id, t]));
  const projectMap = new Map(snapshot.projects.map((p) => [p.id, p]));

  const entries: Array<{
    track: Track;
    project: Project;
    exercise: Exercise;
    runtime: RuntimeCapabilities;
  }> = [];

  for (const track of snapshot.tracks) {
    const trackProjects = snapshot.projects.filter(
      (p) => p.track_id === track.id
    );
    for (const project of trackProjects) {
      const exs = snapshot.exercises
        .filter((e) => e.project_id === project.id)
        .sort((a, b) => a.order - b.order);
      for (const exercise of exs) {
        const resolvedTrack = trackMap.get(project.track_id);
        const resolvedProject = projectMap.get(exercise.project_id);
        if (!resolvedTrack || !resolvedProject) continue;
        entries.push({
          track: resolvedTrack,
          project: resolvedProject,
          exercise,
          runtime: getRuntimeCapabilities(resolvedProject.id, exercise.slug),
        });
      }
    }
  }

  return entries;
}
