import fs from "node:fs";
import path from "node:path";
import { getCurriculum } from "./content";
import type {
  ExerciseStudioBundle,
  RuntimeCapabilities,
  StudioFile,
  StudioLanguage,
  StudioProjectIndexEntry,
  StudioSiblingExercise,
} from "./studio-types";
import type { Concept, Exercise, Project, SourceEntry, Track } from "./types";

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

export function resolveContainedPath(baseDir: string, relPath: string): string {
  if (!relPath || typeof relPath !== "string") {
    throw new Error("Exercise file path must be a non-empty string.");
  }
  if (
    relPath.startsWith("/") ||
    relPath.startsWith("\\") ||
    /^[a-zA-Z]:/.test(relPath) ||
    path.isAbsolute(relPath)
  ) {
    throw new Error(`Absolute exercise file path rejected: ${relPath}`);
  }
  const segments = relPath.split(/[/\\]/);
  if (segments.some((seg) => seg === "" || seg === "." || seg === "..")) {
    throw new Error(`Unsafe relative segment in exercise file path: ${relPath}`);
  }

  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  const relative = path.relative(resolvedBase, resolvedTarget);

  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(
      `Path traversal rejected for exercise file: ${relPath} (base: ${resolvedBase})`
    );
  }

  return resolvedTarget;
}

export function detectLanguage(fileName: string): StudioLanguage {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".py":
      return "python";
    case ".ts":
    case ".tsx":
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "typescript";
    case ".sql":
      return "sql";
    case ".json":
      return "json";
    case ".md":
    case ".markdown":
      return "markdown";
    default:
      return "text";
  }
}

export function getRuntimeCapabilities(
  projectId: string,
  exerciseSlug: string
): RuntimeCapabilities {
  if (projectId === "cli-http-task-runner") {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: false,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "sql-expense-ledger") {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: true,
      supportsWebContainer: false,
      supportsLocalCli: false,
      requiredPythonPackages: ["pytest", "sqlite3"],
    };
  }

  if (projectId === "grounded-hybrid-rag") {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "structured-tool-agent") {
    const needsPydantic =
      exerciseSlug === "01-strict-schema-extractor" ||
      exerciseSlug === "02-tool-allowlist-dispatcher";
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: needsPydantic ? ["pytest", "pydantic"] : ["pytest"],
    };
  }

  if (projectId === "calibrated-llm-judge") {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "deterministic-coding-eval") {
    if (exerciseSlug === "02-isolated-subprocess-grader") {
      return {
        primary: "local_cli",
        supportsPyodide: false,
        pyodideLimitationNote:
          "This exercise uses subprocess.run() for OS-level isolated Python process grading, which browser WebAssembly (Pyodide) cannot spawn natively. Verify locally via the Local CLI tab.",
        supportsPGlite: false,
        supportsWebContainer: false,
        supportsLocalCli: true,
        requiredPythonPackages: ["pytest"],
      };
    }

    const needsPydantic = exerciseSlug === "01-task-trial-schema";
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: needsPydantic ? ["pytest", "pydantic"] : ["pytest"],
    };
  }

  if (projectId === "mcp-spec-to-pr-pipeline") {
    if (
      exerciseSlug === "01-mcp-repo-server" ||
      exerciseSlug === "02-spec-context-packer"
    ) {
      return {
        primary: "webcontainer",
        supportsPyodide: false,
        supportsPGlite: false,
        supportsWebContainer: true,
        supportsLocalCli: true,
        requiredPythonPackages: [],
      };
    }
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "rate-limiter-circuit-breaker") {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "accessible-headless-primitives") {
    return {
      primary: "webcontainer",
      supportsPyodide: false,
      supportsPGlite: false,
      supportsWebContainer: true,
      supportsLocalCli: true,
      requiredPythonPackages: [],
    };
  }

  if (projectId === "idempotent-payments-webhooks") {
    const supportsSqlInspector =
      exerciseSlug === "01-idempotency-key-ledger" ||
      exerciseSlug === "02-transactional-outbox-worker";
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: supportsSqlInspector,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "multi-tenant-rbac-tracker") {
    if (
      exerciseSlug === "01-tenant-rbac-policy-guard" ||
      exerciseSlug === "02-sse-optimistic-event-log"
    ) {
      return {
        primary: "webcontainer",
        supportsPyodide: false,
        supportsPGlite: false,
        supportsWebContainer: true,
        supportsLocalCli: true,
        requiredPythonPackages: [],
      };
    }
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "contract-property-e2e-harness") {
    if (exerciseSlug === "03-resilient-network-mock-har") {
      return {
        primary: "webcontainer",
        supportsPyodide: false,
        supportsPGlite: false,
        supportsWebContainer: true,
        supportsLocalCli: true,
        requiredPythonPackages: [],
      };
    }
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (projectId === "blue-green-slo-pipeline") {
    return {
      primary: "local_cli",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  if (
    projectId === "accessible-form-keyboard-menu" ||
    projectId === "typed-fullstack-task-board"
  ) {
    return {
      primary: "webcontainer",
      supportsPyodide: false,
      supportsPGlite: false,
      supportsWebContainer: true,
      supportsLocalCli: true,
      requiredPythonPackages: [],
    };
  }

  if (projectId === "structured-prompt-json-validator") {
    const needsPydantic = exerciseSlug === "02-json-fence-repair-validator";
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: needsPydantic ? ["pytest", "pydantic"] : ["pytest"],
    };
  }

  if (
    projectId === "fp-dom-layout-events" ||
    projectId === "fp-forms-cookies-state-lifecycle" ||
    projectId === "virtualized-collaborative-grid-performance" ||
    projectId === "realtime-collaborative-workspace-sse"
  ) {
    return {
      primary: "webcontainer",
      supportsPyodide: false,
      supportsPGlite: false,
      supportsWebContainer: true,
      supportsLocalCli: true,
      requiredPythonPackages: [],
    };
  }

  if (
    projectId === "kv-ttl-cache-store" ||
    projectId === "restful-notes-validation-api" ||
    projectId === "spec-repo-context-checklist" ||
    projectId === "golden-dataset-unit-grader" ||
    projectId === "risk-based-smoke-test-suite" ||
    projectId === "container-health-config-metrics" ||
    projectId === "fp-bytes-streams-git-objects" ||
    projectId === "fp-data-structures-complexity" ||
    projectId === "fp-http-routing-sql-basics" ||
    projectId === "fp-tokens-embeddings-bm25" ||
    projectId === "fp-specs-diffs-ast-gates" ||
    projectId === "fp-metrics-calibration-stats" ||
    projectId === "fp-assertions-boundaries-doubles" ||
    projectId === "fp-processes-ports-dns-containers" ||
    projectId === "structured-logging-observability-cli" ||
    projectId === "distributed-config-feature-flag-engine" ||
    projectId === "distributed-job-scheduler-raft-lease" ||
    projectId === "multi-region-outbox-cqrs-ledger" ||
    projectId === "production-genai-gateway-routing-guardrails" ||
    projectId === "automated-codemod-migration-pipeline" ||
    projectId === "chaos-fault-injection-slo-testbed" ||
    projectId === "iac-secrets-rotation-observability-stack"
  ) {
    return {
      primary: "pyodide",
      supportsPyodide: true,
      supportsPGlite: false,
      supportsWebContainer: false,
      supportsLocalCli: true,
      requiredPythonPackages: ["pytest"],
    };
  }

  return {
    primary: "local_cli",
    supportsPyodide: false,
    supportsPGlite: false,
    supportsWebContainer: false,
    supportsLocalCli: true,
    requiredPythonPackages: [],
  };
}

function readExerciseFiles(
  projectId: string,
  exercise: Exercise
): StudioFile[] {
  const contentDir = resolveContentDir();
  const projectsRoot = path.join(contentDir, "projects");
  const exerciseDir = resolveContainedPath(
    projectsRoot,
    path.join(projectId, "exercises", exercise.slug)
  );
  const starterDir = path.join(exerciseDir, "starter");
  const testsDir = path.join(exerciseDir, "tests");

  const files: StudioFile[] = [];

  for (const rel of exercise.starter_files) {
    const absPath = resolveContainedPath(starterDir, rel);
    const normalizedRel = rel.replace(/\\/g, "/");
    const name = path.posix.basename(normalizedRel);
    files.push({
      path: `starter/${normalizedRel}`,
      name,
      content: fs.readFileSync(absPath, "utf-8"),
      role: "starter",
      readOnly: false,
      language: detectLanguage(name),
    });
  }

  for (const rel of exercise.test_files) {
    const absPath = resolveContainedPath(testsDir, rel);
    const normalizedRel = rel.replace(/\\/g, "/");
    const name = path.posix.basename(normalizedRel);
    files.push({
      path: `tests/${normalizedRel}`,
      name,
      content: fs.readFileSync(absPath, "utf-8"),
      role: "test",
      readOnly: true,
      language: detectLanguage(name),
    });
  }

  return files;
}

export function getExerciseStudioBundle(
  projectId: string,
  exerciseSlug: string
): ExerciseStudioBundle | null {
  const curriculum = getCurriculum();
  const project = curriculum.projects.find((p) => p.id === projectId);
  if (!project) {
    return null;
  }

  const track = curriculum.tracks.find((t) => t.id === project.track_id);
  if (!track) {
    return null;
  }

  const projectExercises = curriculum.exercises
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
    curriculum.concepts.map((c) => [c.id, c])
  );
  const concepts: Concept[] = exercise.concepts
    .map((cid) => conceptsById.get(cid))
    .filter((c): c is Concept => Boolean(c));

  const sourcesById: Record<string, SourceEntry> = Object.fromEntries(
    curriculum.sources.map((s) => [s.id, s])
  );
  const allBooks: SourceEntry[] = curriculum.sources.filter(
    (s) => s.type === "book"
  );

  const allProjectsIndex: Record<string, StudioProjectIndexEntry> = {};
  for (const p of curriculum.projects) {
    const firstEx = curriculum.exercises
      .filter((e) => e.project_id === p.id)
      .sort((a, b) => a.order - b.order)[0];
    allProjectsIndex[p.id] = {
      trackId: p.track_id,
      title: p.title,
      firstExerciseSlug: firstEx?.slug ?? p.exercises[0] ?? "",
    };
  }

  const files = readExerciseFiles(project.id, exercise);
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

export function getAllStudioIndexEntries(): Array<{
  track: Track;
  project: Project;
  exercise: Exercise;
  runtime: RuntimeCapabilities;
}> {
  const curriculum = getCurriculum();
  const trackMap = new Map(curriculum.tracks.map((t) => [t.id, t]));
  const projectMap = new Map(curriculum.projects.map((p) => [p.id, p]));

  const entries: Array<{
    track: Track;
    project: Project;
    exercise: Exercise;
    runtime: RuntimeCapabilities;
  }> = [];

  for (const track of curriculum.tracks) {
    const trackProjects = curriculum.projects.filter(
      (p) => p.track_id === track.id
    );
    for (const project of trackProjects) {
      const exs = curriculum.exercises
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
