"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  Download,
  FileCode2,
  FolderGit2,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  LogOut,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { Auth0SessionUser } from "@/lib/auth0";
import type {
  AdminConcept,
  AdminExercise,
  AdminProject,
  AdminSource,
  AdminTrack,
  CurriculumEntityKind,
  CurriculumSnapshot,
  CurriculumStage,
  CurriculumValidationResult,
  ExerciseFileContent,
  LaymanStep,
} from "@/lib/curriculum-db";
import type {
  ConceptSourceRef,
  PlannedProject,
  ProjectDifficulty,
  QuizItem,
  ReadAndInvestigateItem,
  RuntimeTier,
  SourceType,
  TrackStatus,
  VerificationMode,
} from "@/lib/types";

type AdminTab =
  | "overview"
  | "tracks"
  | "projects"
  | "exercises"
  | "concepts"
  | "sources";

interface AdminCmsWorkbenchProps {
  initialSnapshot: CurriculumSnapshot;
  initialValidation: CurriculumValidationResult;
  user: Auth0SessionUser;
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function joinLines(items: readonly string[] | undefined): string {
  return (items ?? []).join("\n");
}

function makeEmptyTrack(): AdminTrack {
  return {
    id: "",
    number: "09",
    title: "",
    tagline: "",
    status: "active",
    core_focus: [""],
    primary_stack: [""],
    builds_on_tracks: [],
    projects: [],
    planned_projects: [],
    license: "CC-BY-4.0",
  };
}

function makeEmptyProject(defaultTrackId: string): AdminProject {
  return {
    id: "",
    track_id: defaultTrackId,
    title: "",
    difficulty: "intermediate",
    stage: "intermediate",
    estimated_hours: 8,
    runtime_tier: "wasm",
    stack: ["Python"],
    builds_on: [],
    first_pass: "",
    final_capstone: "",
    read_and_investigate: [
      {
        repo: "",
        url: "https://github.com/",
        target_paths: ["src/"],
        focus_question: "",
      },
    ],
    exercises: [],
    license: "CC-BY-4.0",
    overview_md: "",
    overview_html: "",
    overview_summary: "",
    plain_english_summary: "",
  };
}

function makeEmptyLaymanStep(): LaymanStep {
  return {
    title: "",
    explanation: "",
  };
}

function makeEmptyExercise(
  defaultProjectId: string,
  nextOrder: number,
  defaultConcepts: string[]
): AdminExercise {
  return {
    id: defaultProjectId ? `${defaultProjectId}/` : "",
    slug: "",
    project_id: defaultProjectId,
    title: "",
    order: nextOrder,
    stage: "intermediate",
    estimated_minutes: 30,
    runtime_tier: "wasm",
    concepts: defaultConcepts.slice(0, 3),
    try_first: ["Run the starter test suite to observe the initial failure."],
    scope_guardrails: ["Keep all logic within the provided starter module."],
    verification_spec: {
      mode: "unit_tests",
      command: "pytest",
      rubric: ["All unit tests pass cleanly."],
    },
    starter_files: ["starter/main.py"],
    test_files: ["tests/test_main.py"],
    starter_file_contents: [{ path: "starter/main.py", content: "" }],
    test_file_contents: [{ path: "tests/test_main.py", content: "" }],
    license: "CC-BY-4.0",
    prompt_md: "",
    prompt_html: "",
    prompt_summary: "",
    layman_steps: [
      makeEmptyLaymanStep(),
      makeEmptyLaymanStep(),
      makeEmptyLaymanStep(),
    ],
  };
}

function makeEmptyQuizItem(idx: number): QuizItem {
  return {
    id: `quiz-item-${idx + 1}`,
    question: "",
    expected_answer: "",
    explanation: "",
    common_misconception: "",
  };
}

function makeEmptyConcept(defaultSourceId: string): AdminConcept {
  return {
    id: "",
    title: "",
    license: "CC-BY-4.0",
    definition: "",
    layman_steps: [
      makeEmptyLaymanStep(),
      makeEmptyLaymanStep(),
      makeEmptyLaymanStep(),
    ],
    tags: ["systems"],
    sources: [
      {
        source_id: defaultSourceId,
        section: "Chapter 1",
      },
    ],
    quiz: [makeEmptyQuizItem(0), makeEmptyQuizItem(1), makeEmptyQuizItem(2)],
  };
}

function makeEmptySource(): AdminSource {
  return {
    id: "",
    type: "book",
    title: "",
    authors: [""],
    year: 2024,
    isbn: "",
    publisher: "",
    url: "https://",
  };
}

export function AdminSignOutButton() {
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("/admin");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <button
      type="button"
      data-testid="admin-sign-out-btn"
      disabled={signingOut}
      onClick={() => void handleSignOut()}
      className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle disabled:opacity-60"
    >
      <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
    </button>
  );
}

function StringListEditor({
  label,
  items,
  placeholder,
  onChange,
  addLabel = "Add Item",
}: {
  label: string;
  items: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
  addLabel?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-secondary">{label}</span>
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>{addLabel}</span>
        </button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-[6px] border border-hairline bg-canvas px-3 py-2 text-xs text-ink-muted">
          No entries yet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span className="w-6 shrink-0 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                {idx + 1}.
              </span>
              <input
                type="text"
                value={item}
                placeholder={placeholder}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
                className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="button"
                aria-label={`Remove ${label} item ${idx + 1}`}
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-surface text-ink-muted hover:border-fail/40 hover:text-fail"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LaymanStepsEditor({
  label,
  steps,
  onChange,
  requireAnalogy = false,
  testId,
}: {
  label: string;
  steps: LaymanStep[];
  onChange: (next: LaymanStep[]) => void;
  requireAnalogy?: boolean;
  testId?: string;
}) {
  const canAdd = steps.length < 4;
  const canRemove = steps.length > 3;

  return (
    <div
      data-testid={testId}
      className="space-y-3 rounded-[8px] border border-hairline bg-canvas p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Lightbulb className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span className="text-xs font-semibold text-ink">{label}</span>
          <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
            {steps.length} / 3–4
          </span>
          {requireAnalogy ? (
            <span className="text-[11px] text-ink-muted">
              At least 1 step requires an analogy (10–400 chars)
            </span>
          ) : null}
        </div>
        <button
          type="button"
          disabled={!canAdd}
          onClick={() => onChange([...steps, makeEmptyLaymanStep()])}
          className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-50"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>Add Step</span>
        </button>
      </div>

      {steps.length === 0 ? (
        <p className="rounded-[6px] border border-hairline bg-surface px-3 py-2 text-xs text-ink-muted">
          No steps yet. Add 3–4 plain-English steps.
        </p>
      ) : (
        <div className="space-y-2.5">
          {steps.map((step, idx) => {
            const updateStep = (patch: Partial<LaymanStep>) => {
              const next = [...steps];
              const merged: LaymanStep = { ...step, ...patch };
              if (
                merged.analogy !== undefined &&
                merged.analogy.trim().length === 0
              ) {
                delete merged.analogy;
              }
              next[idx] = merged;
              onChange(next);
            };

            return (
              <div
                key={idx}
                className="space-y-2 rounded-[6px] border border-hairline bg-surface p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tabular-nums text-ink-muted">
                    Step {idx + 1}
                  </span>
                  {canRemove ? (
                    <button
                      type="button"
                      aria-label={`Remove ${label} step ${idx + 1}`}
                      onClick={() => onChange(steps.filter((_, i) => i !== idx))}
                      className="inline-flex h-6 items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-1.5 text-[11px] text-ink-muted hover:border-fail/40 hover:text-fail"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <input
                  type="text"
                  aria-label={`${label} step ${idx + 1} title`}
                  placeholder="Step title (3–120 chars)"
                  value={step.title}
                  onChange={(e) => updateStep({ title: e.target.value })}
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />

                <textarea
                  rows={2}
                  aria-label={`${label} step ${idx + 1} explanation`}
                  placeholder="Plain-English explanation (20–650 chars)"
                  value={step.explanation}
                  onChange={(e) => updateStep({ explanation: e.target.value })}
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2 text-xs text-ink"
                />

                <input
                  type="text"
                  aria-label={`${label} step ${idx + 1} analogy`}
                  placeholder="Everyday analogy (optional, 10–400 chars when provided)"
                  value={step.analogy ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.trim().length === 0) {
                      const next = [...steps];
                      const cleaned: LaymanStep = {
                        title: step.title,
                        explanation: step.explanation,
                      };
                      next[idx] = cleaned;
                      onChange(next);
                    } else {
                      updateStep({ analogy: val });
                    }
                  }}
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StageSelector({
  value,
  onChange,
  label = "Stage",
  testId,
}: {
  value: CurriculumStage;
  onChange: (next: CurriculumStage) => void;
  label?: string;
  testId?: string;
}) {
  const options: Array<{ value: CurriculumStage; label: string }> = [
    { value: "first_principles", label: "0. First Principles" },
    { value: "beginner", label: "1. Beginner" },
    { value: "intermediate", label: "2. Intermediate" },
    { value: "advanced", label: "3. Advanced" },
  ];

  return (
    <div className="space-y-1">
      <span className="block text-xs font-medium text-ink-secondary">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        data-testid={testId}
        className="flex flex-wrap gap-1 rounded-[6px] border border-hairline bg-canvas p-1"
      >
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={`flex-1 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? "bg-accent text-accent-ink"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ExerciseFilesEditor({
  label,
  files,
  defaultPrefix,
  onChange,
}: {
  label: string;
  files: ExerciseFileContent[];
  defaultPrefix: string;
  onChange: (next: ExerciseFileContent[]) => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, files.length - 1));
  const activeFile = files[safeIdx];

  return (
    <div className="space-y-2 rounded-[8px] border border-hairline bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
          <FileCode2 className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span>{label}</span>
          <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
            {files.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            const nextIndex = files.length + 1;
            const next = [
              ...files,
              { path: `${defaultPrefix}file_${nextIndex}.py`, content: "" },
            ];
            onChange(next);
            setSelectedIdx(next.length - 1);
          }}
          className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>Add File</span>
        </button>
      </div>

      {files.length === 0 ? (
        <p className="text-xs text-ink-muted">At least one file is required.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {files.map((file, idx) => (
              <button
                key={`${idx}-${file.path}`}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`rounded-[6px] border px-2 py-1 font-mono text-[11px] transition-colors ${
                  idx === safeIdx
                    ? "border-accent bg-accent-subtle text-accent"
                    : "border-hairline bg-surface text-ink-secondary hover:text-ink"
                }`}
              >
                {file.path || `untitled-${idx + 1}`}
              </button>
            ))}
          </div>

          {activeFile ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={`${label} relative path`}
                  value={activeFile.path}
                  onChange={(e) => {
                    const next = [...files];
                    next[safeIdx] = { ...activeFile, path: e.target.value };
                    onChange(next);
                  }}
                  placeholder={`${defaultPrefix}main.py`}
                  className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
                />
                {files.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Remove ${activeFile.path}`}
                    onClick={() => {
                      const next = files.filter((_, i) => i !== safeIdx);
                      onChange(next);
                      setSelectedIdx(Math.max(0, safeIdx - 1));
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 text-xs text-fail hover:border-fail/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <textarea
                rows={8}
                aria-label={`${label} file contents`}
                value={activeFile.content}
                onChange={(e) => {
                  const next = [...files];
                  next[safeIdx] = { ...activeFile, content: e.target.value };
                  onChange(next);
                }}
                className="w-full rounded-[6px] border border-hairline bg-surface p-2.5 font-mono text-xs leading-relaxed text-ink"
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export function AdminCmsWorkbench({
  initialSnapshot,
  initialValidation,
  user,
}: AdminCmsWorkbenchProps) {
  const [snapshot, setSnapshot] = useState<CurriculumSnapshot>(initialSnapshot);
  const [validation, setValidation] =
    useState<CurriculumValidationResult>(initialValidation);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [busy, setBusy] = useState(false);
  const [validating, setValidating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);

  // Track editor state
  const [trackMode, setTrackMode] = useState<"create" | "update">("update");
  const [trackForm, setTrackForm] = useState<AdminTrack>(
    () => initialSnapshot.tracks[0] ?? makeEmptyTrack()
  );

  // Project editor state
  const [projectMode, setProjectMode] = useState<"create" | "update">("update");
  const [projectForm, setProjectForm] = useState<AdminProject>(
    () =>
      initialSnapshot.projects[0] ??
      makeEmptyProject(initialSnapshot.tracks[0]?.id ?? "")
  );

  // Exercise editor state
  const [exerciseFilterProject, setExerciseFilterProject] = useState<string>("all");
  const [exerciseMode, setExerciseMode] = useState<"create" | "update">("update");
  const [exerciseForm, setExerciseForm] = useState<AdminExercise>(
    () =>
      initialSnapshot.exercises[0] ??
      makeEmptyExercise(
        initialSnapshot.projects[0]?.id ?? "",
        1,
        initialSnapshot.concepts.slice(0, 3).map((c) => c.id)
      )
  );

  // Concept editor state
  const [conceptSearch, setConceptSearch] = useState("");
  const [conceptMode, setConceptMode] = useState<"create" | "update">("update");
  const [conceptForm, setConceptForm] = useState<AdminConcept>(
    () =>
      initialSnapshot.concepts[0] ??
      makeEmptyConcept(initialSnapshot.sources[0]?.id ?? "")
  );

  // Source editor state
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceMode, setSourceMode] = useState<"create" | "update">("update");
  const [sourceForm, setSourceForm] = useState<AdminSource>(
    () => initialSnapshot.sources[0] ?? makeEmptySource()
  );

  const isReadOnly =
    snapshot.source !== "d1" && snapshot.source !== "sqlite";

  const stageCounts = useMemo(() => {
    const projectCounts: Record<CurriculumStage, number> = {
      first_principles: 0,
      beginner: 0,
      intermediate: 0,
      advanced: 0,
    };
    for (const p of snapshot.projects) {
      projectCounts[p.stage] = (projectCounts[p.stage] ?? 0) + 1;
    }
    const exerciseCounts: Record<CurriculumStage, number> = {
      first_principles: 0,
      beginner: 0,
      intermediate: 0,
      advanced: 0,
    };
    for (const e of snapshot.exercises) {
      exerciseCounts[e.stage] = (exerciseCounts[e.stage] ?? 0) + 1;
    }
    return { projectCounts, exerciseCounts };
  }, [snapshot.projects, snapshot.exercises]);

  const filteredExercises = useMemo(() => {
    if (exerciseFilterProject === "all") {
      return snapshot.exercises;
    }
    return snapshot.exercises.filter((e) => e.project_id === exerciseFilterProject);
  }, [snapshot.exercises, exerciseFilterProject]);

  const filteredConcepts = useMemo(() => {
    const q = conceptSearch.trim().toLowerCase();
    if (!q) return snapshot.concepts;
    return snapshot.concepts.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [snapshot.concepts, conceptSearch]);

  const filteredSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return snapshot.sources;
    return snapshot.sources.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.authors.some((a) => a.toLowerCase().includes(q))
    );
  }, [snapshot.sources, sourceSearch]);

  async function runValidateCurriculum() {
    setValidating(true);
    setErrorMessages([]);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await res.json()) as CurriculumValidationResult & {
        error?: string;
        errors?: string[];
      };
      if (!res.ok) {
        setErrorMessages(
          payload.errors ?? [payload.error ?? "Validation request failed."]
        );
        return;
      }
      setValidation({
        valid: payload.valid,
        errors: payload.errors,
        stats: payload.stats,
      });
      setStatusMessage(
        payload.valid
          ? "Curriculum validation passed with 0 errors."
          : `Validation finished with ${payload.errors.length} issue(s).`
      );
    } catch {
      setErrorMessages(["Unable to reach /api/admin/validate."]);
    } finally {
      setValidating(false);
    }
  }

  function syncFormsFromSnapshot(
    next: CurriculumSnapshot,
    entity: CurriculumEntityKind,
    id: string,
    afterDelete = false
  ) {
    if (entity === "track") {
      const found = !afterDelete
        ? next.tracks.find((t) => t.id === id)
        : next.tracks[0];
      if (found) {
        setTrackMode("update");
        setTrackForm(found);
      } else {
        setTrackMode("create");
        setTrackForm(makeEmptyTrack());
      }
    } else if (entity === "project") {
      const found = !afterDelete
        ? next.projects.find((p) => p.id === id)
        : next.projects[0];
      if (found) {
        setProjectMode("update");
        setProjectForm(found);
      } else {
        setProjectMode("create");
        setProjectForm(makeEmptyProject(next.tracks[0]?.id ?? ""));
      }
    } else if (entity === "exercise") {
      const found = !afterDelete
        ? next.exercises.find((e) => e.id === id)
        : next.exercises[0];
      if (found) {
        setExerciseMode("update");
        setExerciseForm(found);
      } else {
        setExerciseMode("create");
        setExerciseForm(
          makeEmptyExercise(
            next.projects[0]?.id ?? "",
            1,
            next.concepts.slice(0, 3).map((c) => c.id)
          )
        );
      }
    } else if (entity === "concept") {
      const found = !afterDelete
        ? next.concepts.find((c) => c.id === id)
        : next.concepts[0];
      if (found) {
        setConceptMode("update");
        setConceptForm(found);
      } else {
        setConceptMode("create");
        setConceptForm(makeEmptyConcept(next.sources[0]?.id ?? ""));
      }
    } else if (entity === "source") {
      const found = !afterDelete
        ? next.sources.find((s) => s.id === id)
        : next.sources[0];
      if (found) {
        setSourceMode("update");
        setSourceForm(found);
      } else {
        setSourceMode("create");
        setSourceForm(makeEmptySource());
      }
    }
  }

  async function saveEntity(
    entity: CurriculumEntityKind,
    mode: "create" | "update",
    data: unknown
  ) {
    setBusy(true);
    setErrorMessages([]);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/curriculum", {
        method: mode === "create" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, data }),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        id?: string;
        source?: "d1" | "sqlite";
        tracks?: AdminTrack[];
        projects?: AdminProject[];
        exercises?: AdminExercise[];
        concepts?: AdminConcept[];
        sources?: AdminSource[];
        validation?: CurriculumValidationResult;
        error?: string;
        message?: string;
        errors?: string[];
      };

      if (!res.ok) {
        setErrorMessages(
          payload.errors && payload.errors.length > 0
            ? payload.errors
            : [payload.message ?? payload.error ?? "Failed to save entity."]
        );
        return;
      }

      if (
        payload.tracks &&
        payload.projects &&
        payload.exercises &&
        payload.concepts &&
        payload.sources
      ) {
        const nextSnapshot: CurriculumSnapshot = {
          source: payload.source ?? snapshot.source,
          tracks: payload.tracks,
          projects: payload.projects,
          exercises: payload.exercises,
          concepts: payload.concepts,
          sources: payload.sources,
        };
        setSnapshot(nextSnapshot);
        if (payload.validation) {
          setValidation(payload.validation);
        }
        syncFormsFromSnapshot(nextSnapshot, entity, payload.id ?? "", false);
      }

      setStatusMessage(
        `${mode === "create" ? "Created" : "Updated"} ${entity} '${payload.id ?? ""}' in D1.`
      );
    } catch {
      setErrorMessages(["Network error while saving to /api/admin/curriculum."]);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEntity(entity: CurriculumEntityKind, id: string) {
    if (!id.trim()) return;
    setBusy(true);
    setErrorMessages([]);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/admin/curriculum?entity=${encodeURIComponent(entity)}&id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const payload = (await res.json()) as {
        ok?: boolean;
        id?: string;
        source?: "d1" | "sqlite";
        tracks?: AdminTrack[];
        projects?: AdminProject[];
        exercises?: AdminExercise[];
        concepts?: AdminConcept[];
        sources?: AdminSource[];
        validation?: CurriculumValidationResult;
        error?: string;
        message?: string;
        errors?: string[];
      };

      if (!res.ok) {
        setErrorMessages(
          payload.errors && payload.errors.length > 0
            ? payload.errors
            : [payload.message ?? payload.error ?? "Failed to delete entity."]
        );
        return;
      }

      if (
        payload.tracks &&
        payload.projects &&
        payload.exercises &&
        payload.concepts &&
        payload.sources
      ) {
        const nextSnapshot: CurriculumSnapshot = {
          source: payload.source ?? snapshot.source,
          tracks: payload.tracks,
          projects: payload.projects,
          exercises: payload.exercises,
          concepts: payload.concepts,
          sources: payload.sources,
        };
        setSnapshot(nextSnapshot);
        if (payload.validation) {
          setValidation(payload.validation);
        }
        syncFormsFromSnapshot(nextSnapshot, entity, id, true);
      }

      setStatusMessage(`Deleted ${entity} '${id}' from D1.`);
    } catch {
      setErrorMessages(["Network error while deleting from /api/admin/curriculum."]);
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: "overview", label: "Overview & Health" },
    { id: "tracks", label: "Tracks", count: snapshot.tracks.length },
    { id: "projects", label: "Projects", count: snapshot.projects.length },
    { id: "exercises", label: "Exercises", count: snapshot.exercises.length },
    {
      id: "concepts",
      label: "Concepts & Quizzes",
      count: snapshot.concepts.length,
    },
    { id: "sources", label: "Sources", count: snapshot.sources.length },
  ];

  return (
    <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6">
      {/* Top Status Strip */}
      <section
        aria-label="Curriculum CMS status and actions"
        className="rounded-[8px] border border-hairline bg-surface p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-ink">
                Curriculum CMS
              </h1>
              <span
                data-testid="cms-db-source-badge"
                className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium ${
                  snapshot.source === "d1"
                    ? "border-pass/40 bg-canvas text-pass"
                    : "border-warn/40 bg-canvas text-warn"
                }`}
              >
                <Database className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  {snapshot.source === "d1"
                    ? "D1 Live"
                    : "Disk Fallback (Read-Only)"}
                </span>
              </span>

              <span
                data-testid="cms-validator-badge"
                className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                  validation.valid
                    ? "border-pass/40 bg-canvas text-pass"
                    : "border-fail/40 bg-canvas text-fail"
                }`}
              >
                {validation.valid ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {validation.valid
                    ? "Passed"
                    : `${validation.errors.length} Errors`}
                </span>
              </span>
            </div>
            <p className="text-xs text-ink-secondary">
              Signed in as{" "}
              <span className="font-mono text-ink">
                {user.email ?? user.sub}
              </span>{" "}
              · Role:{" "}
              <span className="font-mono text-ink">{user.role}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="cms-validate-btn"
              disabled={validating}
              onClick={() => void runValidateCurriculum()}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {validating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Validate Curriculum</span>
            </button>

            <a
              href="/api/admin/export?format=json"
              data-testid="cms-export-json-link"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </a>

            <a
              href="/api/admin/export?format=sql"
              data-testid="cms-export-sql-link"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export SQL</span>
            </a>

            <AdminSignOutButton />
          </div>
        </div>

        {isReadOnly ? (
          <div
            data-testid="cms-readonly-banner"
            className="mt-3 flex items-start gap-2 rounded-[6px] border border-warn/40 bg-canvas px-3 py-2 text-xs text-ink-secondary"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-warn"
              aria-hidden="true"
            />
            <span>
              <strong className="font-semibold text-ink">Read-only mode:</strong>{" "}
              Cloudflare D1 is not configured in this environment, so curriculum
              rows are loaded from <code className="font-mono">content/</code> on
              disk. Validation and JSON/SQL exports remain active.
            </span>
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-[6px] border border-pass/40 bg-canvas px-3 py-2 text-xs text-pass"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        ) : null}

        {errorMessages.length > 0 ? (
          <div
            role="alert"
            className="mt-3 space-y-1 rounded-[6px] border border-fail/40 bg-canvas px-3 py-2 text-xs text-fail"
          >
            {errorMessages.map((msg, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{msg}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Tabs */}
      <nav
        aria-label="Curriculum CMS sections"
        role="tablist"
        className="flex flex-wrap gap-1.5 rounded-[8px] border border-hairline bg-surface p-1.5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`cms-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-accent-subtle text-accent"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined ? (
                <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Tab 1: Overview & Health */}
      {activeTab === "overview" ? (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Tracks", value: validation.stats.tracks, icon: Layers },
              {
                label: "Projects",
                value: validation.stats.projects,
                icon: FolderGit2,
              },
              {
                label: "Exercises",
                value: validation.stats.exercises,
                icon: Code2,
              },
              {
                label: "Concepts",
                value: validation.stats.concepts,
                icon: ListChecks,
              },
              { label: "Sources", value: validation.stats.sources, icon: BookOpen },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-[8px] border border-hairline bg-surface p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>{stat.label}</span>
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
                    {stat.value}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[8px] border border-hairline bg-surface p-4">
              <h2 className="text-sm font-semibold text-ink">
                Stage Distribution
              </h2>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Stage classification across projects and exercises for First
                Principles → Beginner → Intermediate → Advanced progression.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                {(
                  [
                    "first_principles",
                    "beginner",
                    "intermediate",
                    "advanced",
                  ] as const
                ).map((stage) => (
                  <div
                    key={stage}
                    className="rounded-[6px] border border-hairline bg-canvas p-2.5"
                  >
                    <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      {stage.replace("_", " ")}
                    </div>
                    <div className="mt-1.5 font-mono text-xs tabular-nums text-ink">
                      {stageCounts.projectCounts[stage]} projects
                    </div>
                    <div className="font-mono text-xs tabular-nums text-ink-secondary">
                      {stageCounts.exerciseCounts[stage]} exercises
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[8px] border border-hairline bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">
                  DAG &amp; Schema Validation Report
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {validation.errors.length} issue(s)
                </span>
              </div>
              {validation.valid ? (
                <div className="mt-3 flex items-center gap-2 rounded-[6px] border border-pass/40 bg-canvas px-3 py-2.5 text-xs text-pass">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    All track/project DAG edges, referential integrity links,
                    3-item quizzes, ISBNs, and prose guardrails passed.
                  </span>
                </div>
              ) : (
                <ul className="mt-3 max-h-56 space-y-1.5 overflow-y-auto text-xs text-fail">
                  {validation.errors.map((err, idx) => (
                    <li
                      key={idx}
                      className="rounded-[6px] border border-fail/30 bg-canvas px-2.5 py-1.5"
                    >
                      {err}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* Tab 2: Tracks */}
      {activeTab === "tracks" ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-2 rounded-[8px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Tracks
              </h2>
              <button
                type="button"
                onClick={() => {
                  setTrackMode("create");
                  setTrackForm(makeEmptyTrack());
                }}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink hover:border-border-strong"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
            <div className="max-h-[540px] space-y-1 overflow-y-auto">
              {snapshot.tracks.map((track) => {
                const selected =
                  trackMode === "update" && trackForm.id === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      setTrackMode("update");
                      setTrackForm(track);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-hairline bg-canvas text-ink hover:border-border-strong"
                    }`}
                  >
                    <span className="min-w-0 truncate font-medium">
                      <span className="mr-1.5 font-mono tabular-nums">
                        {track.number}
                      </span>
                      {track.title}
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      {track.status}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveEntity("track", trackMode, trackForm);
            }}
            className="min-w-0 space-y-4 rounded-[8px] border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {trackMode === "create"
                  ? "Create Track"
                  : `Edit Track: ${trackForm.id}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {trackMode === "update" ? (
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => void deleteEntity("track", trackForm.id)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-3 py-1.5 text-xs font-medium text-fail hover:bg-subtle disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || isReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{trackMode === "create" ? "Create Track" : "Save Track"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Track ID</span>
                <input
                  type="text"
                  required
                  disabled={trackMode === "update"}
                  value={trackForm.id}
                  onChange={(e) =>
                    setTrackForm({ ...trackForm, id: e.target.value })
                  }
                  placeholder="distributed-systems"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink disabled:opacity-60"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Number (00–09)
                </span>
                <input
                  type="text"
                  required
                  value={trackForm.number}
                  onChange={(e) =>
                    setTrackForm({ ...trackForm, number: e.target.value })
                  }
                  placeholder="00"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Status</span>
                <select
                  value={trackForm.status}
                  onChange={(e) =>
                    setTrackForm({
                      ...trackForm,
                      status: e.target.value as TrackStatus,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="active">active</option>
                  <option value="metadata_only">metadata_only</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">Title</span>
              <input
                type="text"
                required
                value={trackForm.title}
                onChange={(e) =>
                  setTrackForm({ ...trackForm, title: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">Tagline</span>
              <textarea
                rows={2}
                required
                value={trackForm.tagline}
                onChange={(e) =>
                  setTrackForm({ ...trackForm, tagline: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Core Focus (one per line)
                </span>
                <textarea
                  rows={4}
                  value={joinLines(trackForm.core_focus)}
                  onChange={(e) =>
                    setTrackForm({
                      ...trackForm,
                      core_focus: splitLines(e.target.value),
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Primary Stack (one per line)
                </span>
                <textarea
                  rows={4}
                  value={joinLines(trackForm.primary_stack)}
                  onChange={(e) =>
                    setTrackForm({
                      ...trackForm,
                      primary_stack: splitLines(e.target.value),
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-ink-secondary">
                Builds On Tracks (DAG Prerequisites)
              </span>
              <div className="flex flex-wrap gap-2 rounded-[6px] border border-hairline bg-canvas p-2.5">
                {snapshot.tracks
                  .filter((t) => t.id !== trackForm.id)
                  .map((t) => {
                    const checked = trackForm.builds_on_tracks.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-xs text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...trackForm.builds_on_tracks, t.id]
                              : trackForm.builds_on_tracks.filter(
                                  (id) => id !== t.id
                                );
                            setTrackForm({ ...trackForm, builds_on_tracks: next });
                          }}
                        />
                        <span className="font-mono text-[11px]">{t.number}</span>
                        <span>{t.id}</span>
                      </label>
                    );
                  })}
              </div>
            </div>

            {trackForm.status === "metadata_only" ? (
              <div className="space-y-2 rounded-[8px] border border-hairline bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    Planned Projects
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTrackForm({
                        ...trackForm,
                        planned_projects: [
                          ...trackForm.planned_projects,
                          { title: "", summary: "", runtime_tier: "wasm" },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11px]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add Planned Project</span>
                  </button>
                </div>
                {trackForm.planned_projects.map((pp: PlannedProject, idx: number) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-[6px] border border-hairline bg-surface p-2 sm:grid-cols-3"
                  >
                    <input
                      type="text"
                      placeholder="Title"
                      value={pp.title}
                      onChange={(e) => {
                        const next = [...trackForm.planned_projects];
                        next[idx] = { ...pp, title: e.target.value };
                        setTrackForm({ ...trackForm, planned_projects: next });
                      }}
                      className="rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Summary"
                      value={pp.summary}
                      onChange={(e) => {
                        const next = [...trackForm.planned_projects];
                        next[idx] = { ...pp, summary: e.target.value };
                        setTrackForm({ ...trackForm, planned_projects: next });
                      }}
                      className="rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        value={pp.runtime_tier}
                        onChange={(e) => {
                          const next = [...trackForm.planned_projects];
                          next[idx] = {
                            ...pp,
                            runtime_tier: e.target.value as RuntimeTier,
                          };
                          setTrackForm({ ...trackForm, planned_projects: next });
                        }}
                        className="flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                      >
                        <option value="wasm">wasm</option>
                        <option value="cloud_sandbox">cloud_sandbox</option>
                        <option value="local_cli">local_cli</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setTrackForm({
                            ...trackForm,
                            planned_projects: trackForm.planned_projects.filter(
                              (_, i) => i !== idx
                            ),
                          })
                        }
                        className="rounded-[6px] border border-hairline p-1 text-fail"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </form>
        </section>
      ) : null}

      {/* Tab 3: Projects */}
      {activeTab === "projects" ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-2 rounded-[8px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Projects
              </h2>
              <button
                type="button"
                onClick={() => {
                  setProjectMode("create");
                  setProjectForm(
                    makeEmptyProject(snapshot.tracks[0]?.id ?? "")
                  );
                }}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink hover:border-border-strong"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
            <div className="max-h-[580px] space-y-1 overflow-y-auto">
              {snapshot.projects.map((proj) => {
                const selected =
                  projectMode === "update" && projectForm.id === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      setProjectMode("update");
                      setProjectForm(proj);
                    }}
                    className={`flex w-full flex-col gap-1 rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-hairline bg-canvas text-ink hover:border-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{proj.title}</span>
                      <span className="shrink-0 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                        {proj.stage}
                      </span>
                    </div>
                    <span className="truncate font-mono text-[11px] text-ink-muted">
                      {proj.track_id} / {proj.id}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveEntity("project", projectMode, projectForm);
            }}
            className="min-w-0 space-y-4 rounded-[8px] border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {projectMode === "create"
                  ? "Create Project"
                  : `Edit Project: ${projectForm.id}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {projectMode === "update" ? (
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => void deleteEntity("project", projectForm.id)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-3 py-1.5 text-xs font-medium text-fail hover:bg-subtle disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || isReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {projectMode === "create" ? "Create Project" : "Save Project"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Project ID</span>
                <input
                  type="text"
                  required
                  disabled={projectMode === "update"}
                  value={projectForm.id}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, id: e.target.value })
                  }
                  placeholder="http-router"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink disabled:opacity-60"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Track</span>
                <select
                  value={projectForm.track_id}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, track_id: e.target.value })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  {snapshot.tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.number} — {t.title}
                    </option>
                  ))}
                </select>
              </label>

              <StageSelector
                label="Stage"
                testId="project-stage-selector"
                value={projectForm.stage}
                onChange={(stage) => setProjectForm({ ...projectForm, stage })}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-ink-secondary">Title</span>
                <input
                  type="text"
                  required
                  value={projectForm.title}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, title: e.target.value })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Difficulty</span>
                <select
                  value={projectForm.difficulty}
                  onChange={(e) =>
                    setProjectForm({
                      ...projectForm,
                      difficulty: e.target.value as ProjectDifficulty,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="foundation">foundation</option>
                  <option value="intermediate">intermediate</option>
                  <option value="advanced">advanced</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Runtime / Hours
                </span>
                <div className="flex gap-1.5">
                  <select
                    value={projectForm.runtime_tier}
                    onChange={(e) =>
                      setProjectForm({
                        ...projectForm,
                        runtime_tier: e.target.value as RuntimeTier,
                      })
                    }
                    className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1.5 text-xs text-ink"
                  >
                    <option value="wasm">wasm</option>
                    <option value="cloud_sandbox">cloud_sandbox</option>
                    <option value="local_cli">local_cli</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={projectForm.estimated_hours}
                    onChange={(e) =>
                      setProjectForm({
                        ...projectForm,
                        estimated_hours: Number(e.target.value) || 1,
                      })
                    }
                    aria-label="Estimated hours"
                    className="w-16 rounded-[6px] border border-hairline bg-canvas px-2 py-1.5 font-mono text-xs tabular-nums text-ink"
                  />
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">First Pass</span>
                <textarea
                  rows={2}
                  value={projectForm.first_pass}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, first_pass: e.target.value })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Final Capstone
                </span>
                <textarea
                  rows={2}
                  value={projectForm.final_capstone}
                  onChange={(e) =>
                    setProjectForm({
                      ...projectForm,
                      final_capstone: e.target.value,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink-secondary">
                  Plain English Summary (25–450 chars)
                </span>
                <span
                  data-testid="project-plain-english-counter"
                  className={`font-mono text-[11px] tabular-nums ${
                    projectForm.plain_english_summary.trim().length < 25 ||
                    projectForm.plain_english_summary.trim().length > 450
                      ? "text-warn"
                      : "text-ink-muted"
                  }`}
                >
                  {projectForm.plain_english_summary.trim().length} / 25–450 chars
                </span>
              </div>
              <textarea
                rows={3}
                data-testid="project-plain-english-textarea"
                value={projectForm.plain_english_summary}
                onChange={(e) =>
                  setProjectForm({
                    ...projectForm,
                    plain_english_summary: e.target.value,
                  })
                }
                placeholder="Explain what this project builds and why it matters in plain, jargon-free language..."
                className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Stack (one per line)
                </span>
                <textarea
                  rows={3}
                  value={joinLines(projectForm.stack)}
                  onChange={(e) =>
                    setProjectForm({
                      ...projectForm,
                      stack: splitLines(e.target.value),
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>

              <div className="space-y-1 text-xs">
                <span className="block font-medium text-ink-secondary">
                  Builds On Projects (DAG)
                </span>
                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-[6px] border border-hairline bg-canvas p-2">
                  {snapshot.projects
                    .filter((p) => p.id !== projectForm.id)
                    .map((p) => {
                      const checked = projectForm.builds_on.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 text-[11px]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...projectForm.builds_on, p.id]
                                : projectForm.builds_on.filter((id) => id !== p.id);
                              setProjectForm({ ...projectForm, builds_on: next });
                            }}
                          />
                          <span className="font-mono">{p.id}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-[8px] border border-hairline bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink">
                  Read &amp; Investigate Production Codebases
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setProjectForm({
                      ...projectForm,
                      read_and_investigate: [
                        ...projectForm.read_and_investigate,
                        {
                          repo: "",
                          url: "https://github.com/",
                          target_paths: ["src/"],
                          focus_question: "",
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11px]"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Add Reference</span>
                </button>
              </div>
              {projectForm.read_and_investigate.map(
                (ri: ReadAndInvestigateItem, idx: number) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-[6px] border border-hairline bg-surface p-2.5"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        placeholder="org/repo"
                        value={ri.repo}
                        onChange={(e) => {
                          const next = [...projectForm.read_and_investigate];
                          next[idx] = { ...ri, repo: e.target.value };
                          setProjectForm({
                            ...projectForm,
                            read_and_investigate: next,
                          });
                        }}
                        className="rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                      />
                      <input
                        type="url"
                        placeholder="https://github.com/..."
                        value={ri.url}
                        onChange={(e) => {
                          const next = [...projectForm.read_and_investigate];
                          next[idx] = { ...ri, url: e.target.value };
                          setProjectForm({
                            ...projectForm,
                            read_and_investigate: next,
                          });
                        }}
                        className="rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="path1, path2"
                          value={ri.target_paths.join(", ")}
                          onChange={(e) => {
                            const next = [...projectForm.read_and_investigate];
                            next[idx] = {
                              ...ri,
                              target_paths: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            };
                            setProjectForm({
                              ...projectForm,
                              read_and_investigate: next,
                            });
                          }}
                          className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 font-mono text-xs"
                        />
                        {projectForm.read_and_investigate.length > 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setProjectForm({
                                ...projectForm,
                                read_and_investigate:
                                  projectForm.read_and_investigate.filter(
                                    (_, i) => i !== idx
                                  ),
                              })
                            }
                            className="rounded-[6px] border border-hairline p-1 text-fail"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Focus question (>= 15 chars)"
                      value={ri.focus_question}
                      onChange={(e) => {
                        const next = [...projectForm.read_and_investigate];
                        next[idx] = { ...ri, focus_question: e.target.value };
                        setProjectForm({
                          ...projectForm,
                          read_and_investigate: next,
                        });
                      }}
                      className="w-full rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                    />
                  </div>
                )
              )}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">
                Overview Markdown (`overview.md`)
              </span>
              <textarea
                rows={8}
                required
                value={projectForm.overview_md}
                onChange={(e) =>
                  setProjectForm({ ...projectForm, overview_md: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 font-mono text-xs leading-relaxed text-ink"
              />
            </label>
          </form>
        </section>
      ) : null}

      {/* Tab 4: Exercises */}
      {activeTab === "exercises" ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
          <aside className="space-y-2 rounded-[8px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Exercises
              </h2>
              <button
                type="button"
                onClick={() => {
                  const pid =
                    exerciseFilterProject !== "all"
                      ? exerciseFilterProject
                      : snapshot.projects[0]?.id ?? "";
                  const nextOrder =
                    snapshot.exercises.filter((e) => e.project_id === pid)
                      .length + 1;
                  setExerciseMode("create");
                  setExerciseForm(
                    makeEmptyExercise(
                      pid,
                      nextOrder,
                      snapshot.concepts.slice(0, 3).map((c) => c.id)
                    )
                  );
                }}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink hover:border-border-strong"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
            <select
              aria-label="Filter exercises by project"
              value={exerciseFilterProject}
              onChange={(e) => setExerciseFilterProject(e.target.value)}
              className="w-full rounded-[6px] border border-hairline bg-canvas px-2 py-1.5 text-xs text-ink"
            >
              <option value="all">All projects ({snapshot.exercises.length})</option>
              {snapshot.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id}
                </option>
              ))}
            </select>

            <div className="max-h-[540px] space-y-1 overflow-y-auto">
              {filteredExercises.map((ex) => {
                const selected =
                  exerciseMode === "update" && exerciseForm.id === ex.id;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      setExerciseMode("update");
                      setExerciseForm(ex);
                    }}
                    className={`flex w-full flex-col gap-1 rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-hairline bg-canvas text-ink hover:border-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        <span className="mr-1 font-mono tabular-nums">
                          {ex.order}.
                        </span>
                        {ex.title}
                      </span>
                      <span className="shrink-0 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                        {ex.stage}
                      </span>
                    </div>
                    <span className="truncate font-mono text-[11px] text-ink-muted">
                      {ex.id}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveEntity("exercise", exerciseMode, exerciseForm);
            }}
            className="min-w-0 space-y-4 rounded-[8px] border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {exerciseMode === "create"
                  ? "Create Exercise"
                  : `Edit Exercise: ${exerciseForm.id}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {exerciseMode === "update" ? (
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => void deleteEntity("exercise", exerciseForm.id)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-3 py-1.5 text-xs font-medium text-fail hover:bg-subtle disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || isReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {exerciseMode === "create"
                      ? "Create Exercise"
                      : "Save Exercise"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Project</span>
                <select
                  disabled={exerciseMode === "update"}
                  value={exerciseForm.project_id}
                  onChange={(e) => {
                    const projectId = e.target.value;
                    setExerciseForm({
                      ...exerciseForm,
                      project_id: projectId,
                      id: `${projectId}/${exerciseForm.slug}`,
                    });
                  }}
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink disabled:opacity-60"
                >
                  {snapshot.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Slug</span>
                <input
                  type="text"
                  required
                  disabled={exerciseMode === "update"}
                  value={exerciseForm.slug}
                  onChange={(e) => {
                    const slug = e.target.value;
                    setExerciseForm({
                      ...exerciseForm,
                      slug,
                      id: `${exerciseForm.project_id}/${slug}`,
                    });
                  }}
                  placeholder="01-parse-headers"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink disabled:opacity-60"
                />
              </label>

              <StageSelector
                label="Stage"
                testId="exercise-stage-selector"
                value={exerciseForm.stage}
                onChange={(stage) =>
                  setExerciseForm({ ...exerciseForm, stage })
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-ink-secondary">Title</span>
                <input
                  type="text"
                  required
                  value={exerciseForm.title}
                  onChange={(e) =>
                    setExerciseForm({ ...exerciseForm, title: e.target.value })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Order / Mins
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    aria-label="Order"
                    value={exerciseForm.order}
                    onChange={(e) =>
                      setExerciseForm({
                        ...exerciseForm,
                        order: Number(e.target.value) || 1,
                      })
                    }
                    className="w-16 rounded-[6px] border border-hairline bg-canvas px-2 py-1.5 font-mono text-xs tabular-nums text-ink"
                  />
                  <input
                    type="number"
                    min={1}
                    aria-label="Estimated minutes"
                    value={exerciseForm.estimated_minutes}
                    onChange={(e) =>
                      setExerciseForm({
                        ...exerciseForm,
                        estimated_minutes: Number(e.target.value) || 15,
                      })
                    }
                    className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1.5 font-mono text-xs tabular-nums text-ink"
                  />
                </div>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Runtime Tier
                </span>
                <select
                  value={exerciseForm.runtime_tier}
                  onChange={(e) =>
                    setExerciseForm({
                      ...exerciseForm,
                      runtime_tier: e.target.value as RuntimeTier,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="wasm">wasm</option>
                  <option value="cloud_sandbox">cloud_sandbox</option>
                  <option value="local_cli">local_cli</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-ink-secondary">
                  Concepts (select 3–5)
                </span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {exerciseForm.concepts.length} selected
                </span>
              </div>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-[6px] border border-hairline bg-canvas p-2">
                {snapshot.concepts.map((c) => {
                  const checked = exerciseForm.concepts.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-0.5 text-[11px]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...exerciseForm.concepts, c.id]
                            : exerciseForm.concepts.filter((id) => id !== c.id);
                          setExerciseForm({ ...exerciseForm, concepts: next });
                        }}
                      />
                      <span className="font-mono">{c.id}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <StringListEditor
                label="Try First (1–3 prompts)"
                items={exerciseForm.try_first}
                placeholder="Start by inspecting..."
                onChange={(try_first) =>
                  setExerciseForm({ ...exerciseForm, try_first })
                }
                addLabel="Add Hint"
              />

              <StringListEditor
                label="Scope Guardrails"
                items={exerciseForm.scope_guardrails}
                placeholder="Do not implement..."
                onChange={(scope_guardrails) =>
                  setExerciseForm({ ...exerciseForm, scope_guardrails })
                }
                addLabel="Add Guardrail"
              />
            </div>

            <LaymanStepsEditor
              label="Plain English Layman Steps"
              testId="exercise-layman-steps-editor"
              steps={exerciseForm.layman_steps}
              onChange={(layman_steps) =>
                setExerciseForm({ ...exerciseForm, layman_steps })
              }
            />

            <div className="space-y-2 rounded-[8px] border border-hairline bg-canvas p-3">
              <span className="block text-xs font-medium text-ink">
                Verification Spec
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={exerciseForm.verification_spec.mode}
                  onChange={(e) =>
                    setExerciseForm({
                      ...exerciseForm,
                      verification_spec: {
                        ...exerciseForm.verification_spec,
                        mode: e.target.value as VerificationMode,
                      },
                    })
                  }
                  className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="unit_tests">unit_tests</option>
                  <option value="contract_tests">contract_tests</option>
                  <option value="eval_harness">eval_harness</option>
                  <option value="cli_receipt">cli_receipt</option>
                </select>
                <input
                  type="text"
                  value={exerciseForm.verification_spec.command}
                  placeholder="pytest tests/"
                  onChange={(e) =>
                    setExerciseForm({
                      ...exerciseForm,
                      verification_spec: {
                        ...exerciseForm.verification_spec,
                        command: e.target.value,
                      },
                    })
                  }
                  className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-xs text-ink sm:col-span-2"
                />
              </div>
              <StringListEditor
                label="Verification Rubric"
                items={exerciseForm.verification_spec.rubric}
                placeholder="Rubric check item"
                onChange={(rubric) =>
                  setExerciseForm({
                    ...exerciseForm,
                    verification_spec: {
                      ...exerciseForm.verification_spec,
                      rubric,
                    },
                  })
                }
                addLabel="Add Rubric"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              <ExerciseFilesEditor
                label="Starter Files"
                files={exerciseForm.starter_file_contents}
                defaultPrefix="starter/"
                onChange={(starter_file_contents) =>
                  setExerciseForm({
                    ...exerciseForm,
                    starter_file_contents,
                    starter_files: starter_file_contents.map((f) => f.path),
                  })
                }
              />

              <ExerciseFilesEditor
                label="Test Files"
                files={exerciseForm.test_file_contents}
                defaultPrefix="tests/"
                onChange={(test_file_contents) =>
                  setExerciseForm({
                    ...exerciseForm,
                    test_file_contents,
                    test_files: test_file_contents.map((f) => f.path),
                  })
                }
              />
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">
                Exercise Prompt Markdown (`prompt.md`)
              </span>
              <textarea
                rows={7}
                required
                value={exerciseForm.prompt_md}
                onChange={(e) =>
                  setExerciseForm({ ...exerciseForm, prompt_md: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 font-mono text-xs leading-relaxed text-ink"
              />
            </label>
          </form>
        </section>
      ) : null}

      {/* Tab 5: Concepts & Quizzes */}
      {activeTab === "concepts" ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
          <aside className="space-y-2 rounded-[8px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Concepts
              </h2>
              <button
                type="button"
                onClick={() => {
                  setConceptMode("create");
                  setConceptForm(
                    makeEmptyConcept(snapshot.sources[0]?.id ?? "")
                  );
                }}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink hover:border-border-strong"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
            <input
              type="search"
              value={conceptSearch}
              onChange={(e) => setConceptSearch(e.target.value)}
              placeholder="Filter concepts..."
              className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
            />
            <div className="max-h-[540px] space-y-1 overflow-y-auto">
              {filteredConcepts.map((c) => {
                const selected =
                  conceptMode === "update" && conceptForm.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setConceptMode("update");
                      setConceptForm(c);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-hairline bg-canvas text-ink hover:border-border-strong"
                    }`}
                  >
                    <span className="min-w-0 truncate font-medium">
                      {c.title}
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
                      {c.quiz.length}Q
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveEntity("concept", conceptMode, conceptForm);
            }}
            className="min-w-0 space-y-4 rounded-[8px] border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {conceptMode === "create"
                  ? "Create Concept"
                  : `Edit Concept: ${conceptForm.id}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {conceptMode === "update" ? (
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => void deleteEntity("concept", conceptForm.id)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-3 py-1.5 text-xs font-medium text-fail hover:bg-subtle disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || isReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {conceptMode === "create" ? "Create Concept" : "Save Concept"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Concept ID</span>
                <input
                  type="text"
                  required
                  disabled={conceptMode === "update"}
                  value={conceptForm.id}
                  onChange={(e) =>
                    setConceptForm({ ...conceptForm, id: e.target.value })
                  }
                  placeholder="idempotency-keys"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink disabled:opacity-60"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Title</span>
                <input
                  type="text"
                  required
                  value={conceptForm.title}
                  onChange={(e) =>
                    setConceptForm({ ...conceptForm, title: e.target.value })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink-secondary">
                  Definition (40–650 chars)
                </span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {conceptForm.definition.trim().length} chars
                </span>
              </div>
              <textarea
                rows={3}
                required
                value={conceptForm.definition}
                onChange={(e) =>
                  setConceptForm({ ...conceptForm, definition: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
              />
            </label>

            <LaymanStepsEditor
              label="Plain English Layman Steps"
              testId="concept-layman-steps-editor"
              requireAnalogy
              steps={conceptForm.layman_steps}
              onChange={(layman_steps) =>
                setConceptForm({ ...conceptForm, layman_steps })
              }
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Tags (one per line)
                </span>
                <textarea
                  rows={3}
                  value={joinLines(conceptForm.tags)}
                  onChange={(e) =>
                    setConceptForm({
                      ...conceptForm,
                      tags: splitLines(e.target.value),
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 font-mono text-xs text-ink"
                />
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">
                    Source Citations
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConceptForm({
                        ...conceptForm,
                        sources: [
                          ...conceptForm.sources,
                          {
                            source_id: snapshot.sources[0]?.id ?? "",
                            section: "",
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-[11px]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add Citation</span>
                  </button>
                </div>
                <div className="space-y-1.5">
                  {conceptForm.sources.map(
                    (ref: ConceptSourceRef, idx: number) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <select
                          value={ref.source_id}
                          onChange={(e) => {
                            const next = [...conceptForm.sources];
                            next[idx] = { ...ref, source_id: e.target.value };
                            setConceptForm({ ...conceptForm, sources: next });
                          }}
                          className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 font-mono text-xs"
                        >
                          {snapshot.sources.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.id}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Section / Ch."
                          value={ref.section}
                          onChange={(e) => {
                            const next = [...conceptForm.sources];
                            next[idx] = { ...ref, section: e.target.value };
                            setConceptForm({ ...conceptForm, sources: next });
                          }}
                          className="min-w-0 flex-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs"
                        />
                        {conceptForm.sources.length > 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConceptForm({
                                ...conceptForm,
                                sources: conceptForm.sources.filter(
                                  (_, i) => i !== idx
                                ),
                              })
                            }
                            className="rounded-[6px] border border-hairline p-1 text-fail"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* 3-Item Quiz Editor */}
            <div className="space-y-3 rounded-[8px] border border-hairline bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Spaced-Repetition Quiz Cards (Exactly 3 items)
                </span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {conceptForm.quiz.length} / 3
                </span>
              </div>
              {[0, 1, 2].map((idx) => {
                const q = conceptForm.quiz[idx] ?? makeEmptyQuizItem(idx);
                const updateQuizAt = (patch: Partial<QuizItem>) => {
                  const base: QuizItem[] = [0, 1, 2].map(
                    (i) => conceptForm.quiz[i] ?? makeEmptyQuizItem(i)
                  );
                  base[idx] = { ...q, ...patch };
                  setConceptForm({ ...conceptForm, quiz: base });
                };

                return (
                  <div
                    key={idx}
                    className="space-y-2 rounded-[6px] border border-hairline bg-surface p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase text-ink-muted">
                        Card {idx + 1}
                      </span>
                      <input
                        type="text"
                        aria-label={`Quiz item ${idx + 1} ID`}
                        value={q.id}
                        onChange={(e) => updateQuizAt({ id: e.target.value })}
                        placeholder="concept-q1"
                        className="w-56 max-w-full rounded-[6px] border border-hairline bg-canvas px-2 py-1 font-mono text-xs text-ink"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Question (>= 15 chars)"
                      value={q.question}
                      onChange={(e) => updateQuizAt({ question: e.target.value })}
                      className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      type="text"
                      placeholder="Expected answer (>= 15 chars)"
                      value={q.expected_answer}
                      onChange={(e) =>
                        updateQuizAt({ expected_answer: e.target.value })
                      }
                      className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <textarea
                        rows={2}
                        placeholder="Explanation (>= 15 chars)"
                        value={q.explanation}
                        onChange={(e) =>
                          updateQuizAt({ explanation: e.target.value })
                        }
                        className="w-full rounded-[6px] border border-hairline bg-canvas p-2 text-xs text-ink"
                      />
                      <textarea
                        rows={2}
                        placeholder="Common misconception (>= 15 chars)"
                        value={q.common_misconception}
                        onChange={(e) =>
                          updateQuizAt({
                            common_misconception: e.target.value,
                          })
                        }
                        className="w-full rounded-[6px] border border-hairline bg-canvas p-2 text-xs text-ink"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </form>
        </section>
      ) : null}

      {/* Tab 6: Sources */}
      {activeTab === "sources" ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
          <aside className="space-y-2 rounded-[8px] border border-hairline bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Sources
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSourceMode("create");
                  setSourceForm(makeEmptySource());
                }}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink hover:border-border-strong"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
            <input
              type="search"
              value={sourceSearch}
              onChange={(e) => setSourceSearch(e.target.value)}
              placeholder="Filter sources..."
              className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
            />
            <div className="max-h-[540px] space-y-1 overflow-y-auto">
              {filteredSources.map((s) => {
                const selected =
                  sourceMode === "update" && sourceForm.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSourceMode("update");
                      setSourceForm(s);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-hairline bg-canvas text-ink hover:border-border-strong"
                    }`}
                  >
                    <span className="min-w-0 truncate font-medium">
                      {s.title}
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      {s.type}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveEntity("source", sourceMode, sourceForm);
            }}
            className="min-w-0 space-y-4 rounded-[8px] border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <h2 className="text-sm font-semibold text-ink">
                {sourceMode === "create"
                  ? "Create Source"
                  : `Edit Source: ${sourceForm.id}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {sourceMode === "update" ? (
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => void deleteEntity("source", sourceForm.id)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-3 py-1.5 text-xs font-medium text-fail hover:bg-subtle disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || isReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {sourceMode === "create" ? "Create Source" : "Save Source"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Source ID</span>
                <input
                  type="text"
                  required
                  disabled={sourceMode === "update"}
                  value={sourceForm.id}
                  onChange={(e) =>
                    setSourceForm({ ...sourceForm, id: e.target.value })
                  }
                  placeholder="ddia-kleppmann"
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink disabled:opacity-60"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Type</span>
                <select
                  value={sourceForm.type}
                  onChange={(e) =>
                    setSourceForm({
                      ...sourceForm,
                      type: e.target.value as SourceType,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="book">book</option>
                  <option value="rfc">rfc</option>
                  <option value="official_doc">official_doc</option>
                  <option value="paper">paper</option>
                  <option value="codebase">codebase</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">Year</span>
                <input
                  type="number"
                  min={1960}
                  max={2030}
                  required
                  value={sourceForm.year}
                  onChange={(e) =>
                    setSourceForm({
                      ...sourceForm,
                      year: Number(e.target.value) || 2024,
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs tabular-nums text-ink"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">Title</span>
              <input
                type="text"
                required
                value={sourceForm.title}
                onChange={(e) =>
                  setSourceForm({ ...sourceForm, title: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-ink-secondary">
                  Authors (one per line)
                </span>
                <textarea
                  rows={3}
                  value={joinLines(sourceForm.authors)}
                  onChange={(e) =>
                    setSourceForm({
                      ...sourceForm,
                      authors: splitLines(e.target.value),
                    })
                  }
                  className="w-full rounded-[6px] border border-hairline bg-canvas p-2.5 text-xs text-ink"
                />
              </label>

              <div className="space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-ink-secondary">
                    ISBN-10 / ISBN-13 (required for books)
                  </span>
                  <input
                    type="text"
                    value={sourceForm.isbn ?? ""}
                    onChange={(e) =>
                      setSourceForm({ ...sourceForm, isbn: e.target.value })
                    }
                    className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-ink-secondary">
                    Publisher (required for books)
                  </span>
                  <input
                    type="text"
                    value={sourceForm.publisher ?? ""}
                    onChange={(e) =>
                      setSourceForm({
                        ...sourceForm,
                        publisher: e.target.value,
                      })
                    }
                    className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-ink-secondary">URL</span>
              <input
                type="url"
                required
                value={sourceForm.url}
                onChange={(e) =>
                  setSourceForm({ ...sourceForm, url: e.target.value })
                }
                className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
              />
            </label>
          </form>
        </section>
      ) : null}
    </main>
  );
}
