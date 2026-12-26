"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Code2,
  Loader2,
  Play,
  Terminal,
  XCircle,
} from "lucide-react";
import { CenterEditorPane } from "@/components/studio/editor/CenterEditorPane";
import {
  LeftSpecPane,
  type LeftPaneTab,
} from "@/components/studio/left/LeftSpecPane";
import { ByoPdfDrawer } from "@/components/studio/pdf/ByoPdfDrawer";
import { RightRuntimePane } from "@/components/studio/runtime/RightRuntimePane";
import {
  hasSessionHint,
  isApiConfigured,
  putProgressRemote,
} from "@/lib/api-client";
import {
  getRuntimeState,
  getWorkspace,
  mapLocalStatusToBackend,
  saveWorkspace,
} from "@/lib/studio-db";
import type {
  CodeSelectionSnippet,
  ExerciseStudioBundle,
  PdfOpenTarget,
  RuntimeStatusSnapshot,
  StudioFile,
} from "@/lib/studio-types";

export interface StudioWorkbenchProps {
  bundle: ExerciseStudioBundle;
}

type MobilePaneId = "left" | "center" | "right";

function buildStarterFilesMap(files: StudioFile[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const file of files) {
    if (file.role === "starter") {
      map[file.path] = file.content;
    }
  }
  return map;
}

function normalizeStarterFilesMap(
  files: StudioFile[],
  candidate: Record<string, string>
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const file of files) {
    if (file.role === "starter") {
      const value = candidate[file.path];
      map[file.path] = typeof value === "string" ? value : file.content;
    }
  }
  return map;
}

function getDefaultActiveFilePath(files: StudioFile[]): string {
  return (
    files.find((file) => file.role === "starter")?.path ??
    files[0]?.path ??
    ""
  );
}

function subscribeDesktopMedia(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(min-width: 1024px)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(min-width: 1024px)").matches;
}

function getDesktopServerSnapshot(): boolean {
  return true;
}

function renderTopStatusBadge(snapshot: RuntimeStatusSnapshot) {
  switch (snapshot.status) {
    case "running":
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-accent"
        >
          <Loader2
            className="h-3 w-3 shrink-0 animate-spin"
            aria-hidden="true"
          />
          <span>Running</span>
        </span>
      );
    case "passed":
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass"
        >
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Passed</span>
          {snapshot.durationMs !== undefined ? (
            <span className="tabular-nums opacity-85">
              {snapshot.durationMs}ms
            </span>
          ) : null}
        </span>
      );
    case "self_verified":
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass"
        >
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Self-Verified</span>
        </span>
      );
    case "failed":
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-fail/40 bg-fail/10 px-2 py-0.5 font-mono text-[11px] font-medium text-fail"
        >
          <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Failed</span>
          {snapshot.durationMs !== undefined ? (
            <span className="tabular-nums opacity-85">
              {snapshot.durationMs}ms
            </span>
          ) : null}
        </span>
      );
    case "error":
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-warn/40 bg-warn/10 px-2 py-0.5 font-mono text-[11px] font-medium text-warn"
        >
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Error</span>
        </span>
      );
    default:
      return (
        <span
          data-testid="studio-status-badge"
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-muted"
        >
          <Circle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          <span>Idle</span>
        </span>
      );
  }
}

export function StudioWorkbench({ bundle }: StudioWorkbenchProps) {
  const { track, project, exercise, siblingExercises, files, allBooks } =
    bundle;
  const exerciseId = `${project.id}/${exercise.slug}`;

  const isDesktop = useSyncExternalStore(
    subscribeDesktopMedia,
    getDesktopSnapshot,
    getDesktopServerSnapshot
  );

  const [workspaceFiles, setWorkspaceFiles] = useState<Record<string, string>>(
    () => buildStarterFilesMap(files)
  );
  const [activeFilePath, setActiveFilePath] = useState<string>(() =>
    getDefaultActiveFilePath(files)
  );
  const [leftTab, setLeftTab] = useState<LeftPaneTab>("task");
  const [mobilePane, setMobilePane] = useState<MobilePaneId>("left");
  const [pendingSnippet, setPendingSnippet] =
    useState<CodeSelectionSnippet | null>(null);
  const [pdfDrawerOpen, setPdfDrawerOpen] = useState(false);
  const [pdfTarget, setPdfTarget] = useState<PdfOpenTarget | null>(null);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatusSnapshot>({
    status: "idle",
  });

  const workspaceFilesRef = useRef(workspaceFiles);
  workspaceFilesRef.current = workspaceFiles;

  const activeFilePathRef = useRef(activeFilePath);
  activeFilePathRef.current = activeFilePath;

  const hasLocalMutationRef = useRef(false);
  const hasPersistedWorkspaceRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<{
    exerciseId: string;
    files: Record<string, string>;
    activeFilePath: string;
  } | null>(null);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const payload = pendingSaveRef.current;
    if (!payload) return;
    pendingSaveRef.current = null;
    hasPersistedWorkspaceRef.current = true;
    void saveWorkspace(payload).catch(() => {});
  }, []);

  const scheduleWorkspaceSave = useCallback(
    (
      targetExerciseId: string,
      nextFiles: Record<string, string>,
      nextActiveFilePath: string
    ) => {
      pendingSaveRef.current = {
        exerciseId: targetExerciseId,
        files: { ...nextFiles },
        activeFilePath: nextActiveFilePath,
      };
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        const payload = pendingSaveRef.current;
        if (!payload) return;
        pendingSaveRef.current = null;
        hasPersistedWorkspaceRef.current = true;
        void saveWorkspace(payload).catch(() => {});
      }, 300);
    },
    []
  );

  // Reset & hydrate workspace + runtime status when exerciseId changes
  useEffect(() => {
    let cancelled = false;
    hasLocalMutationRef.current = false;
    hasPersistedWorkspaceRef.current = false;

    const initialFiles = buildStarterFilesMap(files);
    const initialActivePath = getDefaultActiveFilePath(files);

    setWorkspaceFiles(initialFiles);
    workspaceFilesRef.current = initialFiles;
    setActiveFilePath(initialActivePath);
    activeFilePathRef.current = initialActivePath;
    setPendingSnippet(null);
    setRuntimeStatus({ status: "idle" });

    void getWorkspace(exerciseId)
      .then((saved) => {
        if (cancelled || !saved || hasLocalMutationRef.current) return;
        hasPersistedWorkspaceRef.current = true;
        const hydratedFiles = normalizeStarterFilesMap(files, saved.files);
        setWorkspaceFiles(hydratedFiles);
        workspaceFilesRef.current = hydratedFiles;
        if (
          saved.activeFilePath &&
          files.some((file) => file.path === saved.activeFilePath)
        ) {
          setActiveFilePath(saved.activeFilePath);
          activeFilePathRef.current = saved.activeFilePath;
        }
      })
      .catch(() => {});

    void getRuntimeState(exerciseId)
      .then((savedRuntime) => {
        if (cancelled || !savedRuntime) return;
        setRuntimeStatus((current) =>
          current.status === "running"
            ? current
            : {
                status: savedRuntime.lastStatus,
                durationMs: savedRuntime.lastDurationMs,
              }
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      flushPendingSave();
    };
  }, [exerciseId, files, flushPendingSave]);

  const handleUpdateFile = useCallback(
    (path: string, content: string) => {
      const fileMeta = files.find((item) => item.path === path);
      if (!fileMeta || fileMeta.readOnly) return;

      hasLocalMutationRef.current = true;
      const nextFiles = {
        ...workspaceFilesRef.current,
        [path]: content,
      };
      workspaceFilesRef.current = nextFiles;
      setWorkspaceFiles(nextFiles);
      scheduleWorkspaceSave(exerciseId, nextFiles, activeFilePathRef.current);
    },
    [exerciseId, files, scheduleWorkspaceSave]
  );

  const handleActiveFileChange = useCallback(
    (nextPath: string) => {
      setActiveFilePath(nextPath);
      activeFilePathRef.current = nextPath;
      if (hasPersistedWorkspaceRef.current || pendingSaveRef.current) {
        scheduleWorkspaceSave(exerciseId, workspaceFilesRef.current, nextPath);
      }
    },
    [exerciseId, scheduleWorkspaceSave]
  );

  const handleReplaceWorkspaceFiles = useCallback(
    (nextFiles: Record<string, string>) => {
      hasLocalMutationRef.current = true;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSaveRef.current = null;

      const normalized = normalizeStarterFilesMap(files, nextFiles);
      workspaceFilesRef.current = normalized;
      setWorkspaceFiles(normalized);
      hasPersistedWorkspaceRef.current = true;
      void saveWorkspace({
        exerciseId,
        files: normalized,
        activeFilePath: activeFilePathRef.current,
      }).catch(() => {});
    },
    [exerciseId, files]
  );

  const handleSendSelectionToNotes = useCallback(
    (snippet: CodeSelectionSnippet) => {
      setPendingSnippet(snippet);
      setLeftTab("notes");
      setMobilePane("left");
    },
    []
  );

  const handleConsumePendingSnippet = useCallback(() => {
    setPendingSnippet(null);
  }, []);

  const handleOpenPdf = useCallback((target: PdfOpenTarget) => {
    setPdfTarget(target);
    setPdfDrawerOpen(true);
  }, []);

  // Global Cmd/Ctrl+Shift+N shortcut when focus is outside CodeMirror
  useEffect(() => {
    function handleWindowKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "n"
      ) {
        const activeEl =
          document.activeElement instanceof Element
            ? document.activeElement
            : null;
        const targetEl =
          event.target instanceof Element ? event.target : activeEl;
        if (targetEl?.closest(".cm-editor")) {
          return;
        }
        event.preventDefault();
        setLeftTab("notes");
        setMobilePane("left");
      }
    }

    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, []);

  const sortedSiblings = useMemo(
    () => [...siblingExercises].sort((a, b) => a.order - b.order),
    [siblingExercises]
  );

  const currentIdx = sortedSiblings.findIndex(
    (item) => item.slug === exercise.slug
  );
  const prevSibling = currentIdx > 0 ? sortedSiblings[currentIdx - 1] : null;
  const nextSibling =
    currentIdx >= 0 && currentIdx < sortedSiblings.length - 1
      ? sortedSiblings[currentIdx + 1]
      : null;

  const mobileTabs: Array<{
    id: MobilePaneId;
    label: string;
    icon: typeof Terminal;
  }> = [
    { id: "left", label: "Task & Notes", icon: Terminal },
    { id: "center", label: "Code Editor", icon: Code2 },
    { id: "right", label: "Run & Verify", icon: Play },
  ];

  const leftPaneNode = (
    <LeftSpecPane
      bundle={bundle}
      activeTab={leftTab}
      onTabChange={setLeftTab}
      pendingSnippet={pendingSnippet}
      onConsumePendingSnippet={handleConsumePendingSnippet}
      onOpenPdf={handleOpenPdf}
    />
  );

  const centerPaneNode = (
    <CenterEditorPane
      exerciseId={exerciseId}
      files={files}
      workspaceFiles={workspaceFiles}
      activeFilePath={activeFilePath}
      onActiveFileChange={handleActiveFileChange}
      onUpdateFile={handleUpdateFile}
      onReplaceWorkspaceFiles={handleReplaceWorkspaceFiles}
      onSendSelectionToNotes={handleSendSelectionToNotes}
    />
  );

  const handleRuntimeStatusChange = useCallback(
    (snapshot: RuntimeStatusSnapshot) => {
      setRuntimeStatus(snapshot);
      const nextStatus = snapshot.status;
      if (
        !isApiConfigured() ||
        !hasSessionHint() ||
        (nextStatus !== "passed" &&
          nextStatus !== "self_verified" &&
          nextStatus !== "failed" &&
          nextStatus !== "error")
      ) {
        return;
      }
      const mappedStatus = mapLocalStatusToBackend(nextStatus, true);
      void getRuntimeState(exerciseId)
        .then((saved) =>
          putProgressRemote(exerciseId, {
            status: mappedStatus,
            checked_rubric_indices: saved?.checkedRubricIndices ?? [],
            last_duration_ms: snapshot.durationMs ?? null,
            updated_at: new Date().toISOString(),
          })
        )
        .catch(() => {});
    },
    [exerciseId]
  );

  const rightPaneNode = (
    <RightRuntimePane
      bundle={bundle}
      workspaceFiles={workspaceFiles}
      onStatusChange={handleRuntimeStatusChange}
    />
  );

  return (
    <main
      data-testid="studio-workbench"
      className="flex min-h-[calc(100dvh-3.375rem)] w-full min-w-0 flex-col bg-canvas lg:h-[calc(100dvh-3.375rem)] lg:overflow-hidden"
    >
      {/* Always-Visible Top Studio Sub-bar */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-hairline bg-surface px-3 py-2.5 sm:px-4">
        <div className="min-w-0 flex-1 space-y-1">
          <nav
            aria-label="Studio breadcrumbs"
            className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-muted"
          >
            <Link
              href="/studio"
              className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
            >
              <ArrowLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Studio</span>
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href={`/tracks/${track.id}/${project.id}`}
              className="rounded-[4px] px-1 py-0.5 text-accent hover:underline"
            >
              {project.title}
            </Link>

            {sortedSiblings.length > 1 ? (
              <div
                className="flex flex-wrap items-center gap-1 pl-1"
                role="group"
                aria-label="Exercise navigation"
              >
                {prevSibling ? (
                  <Link
                    href={`/studio/${project.id}/${prevSibling.slug}`}
                    aria-label={`Previous exercise: ${prevSibling.title}`}
                    className="inline-flex items-center gap-0.5 rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                  >
                    <ChevronLeft
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Prev</span>
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex items-center gap-0.5 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 text-ink-muted opacity-50"
                  >
                    <ChevronLeft
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Prev</span>
                  </span>
                )}

                {nextSibling ? (
                  <Link
                    href={`/studio/${project.id}/${nextSibling.slug}`}
                    aria-label={`Next exercise: ${nextSibling.title}`}
                    className="inline-flex items-center gap-0.5 rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                  >
                    <span>Next</span>
                    <ChevronRight
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex items-center gap-0.5 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 text-ink-muted opacity-50"
                  >
                    <span>Next</span>
                    <ChevronRight
                      className="h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  </span>
                )}
              </div>
            ) : null}
          </nav>

          <h1 className="min-w-0 break-words text-base font-semibold tracking-tight text-ink sm:text-lg">
            {exercise.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {renderTopStatusBadge(runtimeStatus)}

          <span className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
            <Clock
              className="h-3 w-3 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span>{exercise.estimated_minutes} min</span>
          </span>

          <button
            type="button"
            data-testid="open-pdf-drawer-btn"
            onClick={() => setPdfDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          >
            <BookOpen
              className="h-3.5 w-3.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span>PDF Reader</span>
          </button>
        </div>
      </header>

      {/* Workbench Area */}
      {isDesktop ? (
        <div className="min-h-0 min-w-0 flex-1">
          <PanelGroup
            direction="horizontal"
            autoSaveId="shipmap-studio-panels"
            className="h-full min-h-0 w-full"
          >
            <Panel defaultSize={30} minSize={20} className="min-h-0 min-w-0">
              {leftPaneNode}
            </Panel>

            <PanelResizeHandle
              className="studio-resize-handle"
              aria-label="Resize specification and editor panes"
            />

            <Panel defaultSize={42} minSize={28} className="min-h-0 min-w-0">
              {centerPaneNode}
            </Panel>

            <PanelResizeHandle
              className="studio-resize-handle"
              aria-label="Resize editor and runtime panes"
            />

            <Panel defaultSize={28} minSize={20} className="min-h-0 min-w-0">
              {rightPaneNode}
            </Panel>
          </PanelGroup>
        </div>
      ) : (
        <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
          {/* Mobile / Tablet 3-way Segmented Pane Switcher */}
          <div
            role="tablist"
            aria-label="Studio workspace panes"
            className="grid w-full grid-cols-3 gap-1 border-b border-hairline bg-canvas p-1.5"
          >
            {mobileTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = mobilePane === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`studio-mobile-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`studio-mobile-panel-${tab.id}`}
                  onClick={() => setMobilePane(tab.id)}
                  className={`inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-normal rounded-[6px] border px-2 py-1.5 text-center text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-accent bg-accent-subtle text-accent"
                      : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div
            id="studio-mobile-panel-left"
            role="tabpanel"
            aria-labelledby="studio-mobile-tab-left"
            hidden={mobilePane !== "left"}
            className={
              mobilePane === "left"
                ? "flex min-h-[28rem] w-full min-w-0 flex-1 flex-col"
                : "hidden"
            }
          >
            {leftPaneNode}
          </div>

          <div
            id="studio-mobile-panel-center"
            role="tabpanel"
            aria-labelledby="studio-mobile-tab-center"
            hidden={mobilePane !== "center"}
            className={
              mobilePane === "center"
                ? "flex min-h-[28rem] w-full min-w-0 flex-1 flex-col"
                : "hidden"
            }
          >
            {centerPaneNode}
          </div>

          <div
            id="studio-mobile-panel-right"
            role="tabpanel"
            aria-labelledby="studio-mobile-tab-right"
            hidden={mobilePane !== "right"}
            className={
              mobilePane === "right"
                ? "flex min-h-[28rem] w-full min-w-0 flex-1 flex-col"
                : "hidden"
            }
          >
            {rightPaneNode}
          </div>
        </div>
      )}

      {/* Client-side BYO-PDF Drawer */}
      <ByoPdfDrawer
        open={pdfDrawerOpen}
        onOpenChange={setPdfDrawerOpen}
        books={allBooks}
        initialTarget={pdfTarget}
      />
    </main>
  );
}
