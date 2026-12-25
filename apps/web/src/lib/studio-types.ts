import type { Concept, Exercise, Project, SourceEntry, Track } from "./types";

export type StudioLanguage = "python" | "typescript" | "sql" | "json" | "markdown" | "text";

export interface StudioFile {
  path: string;          // e.g. "starter/task_store.py" or "tests/test_task_store.py"
  name: string;          // basename, e.g. "task_store.py"
  content: string;
  role: "starter" | "test";
  readOnly: boolean;     // false for starter, true for test
  language: StudioLanguage;
}

export interface RuntimeCapabilities {
  primary: "pyodide" | "webcontainer" | "local_cli";
  supportsPyodide: boolean;
  pyodideLimitationNote?: string;
  supportsPGlite: boolean;
  supportsWebContainer: boolean;
  supportsLocalCli: boolean;
  requiredPythonPackages: string[]; // e.g. ["pytest", "sqlite3", "pydantic"]
}

export interface StudioSiblingExercise {
  slug: string;
  title: string;
  order: number;
}

export interface StudioProjectIndexEntry {
  trackId: string;
  title: string;
  firstExerciseSlug: string;
}

export interface ExerciseStudioBundle {
  track: Track;
  project: Project;
  exercise: Exercise;
  siblingExercises: StudioSiblingExercise[];
  concepts: Concept[];
  sourcesById: Record<string, SourceEntry>;
  allBooks: SourceEntry[]; // all type === "book" entries from books.yaml
  allProjectsIndex: Record<string, StudioProjectIndexEntry>; // JSON-serializable, never Map
  files: StudioFile[];
  runtime: RuntimeCapabilities;
}

export interface CodeSelectionSnippet {
  filePath: string;
  startLine: number; // 1-indexed inclusive
  endLine: number;   // 1-indexed inclusive
  language: StudioLanguage;
  code: string;
}

export interface PdfOpenTarget {
  sourceId: string;
  sectionHint?: string;
  page?: number;
}

export type RuntimeStatus =
  | "idle"
  | "running"
  | "passed"
  | "failed"
  | "error"
  | "self_verified";

export interface RuntimeStatusSnapshot {
  status: RuntimeStatus;
  durationMs?: number;
}
