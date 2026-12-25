"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import * as Dialog from "@radix-ui/react-dialog";
import { vim } from "@replit/codemirror-vim";
import {
  AlertTriangle,
  FileCode2,
  GitCompareArrows,
  Keyboard,
  Lock,
  NotebookPen,
  RotateCcw,
  X,
} from "lucide-react";
import {
  createSnapshot,
  getEditorPreferences,
  listSnapshots,
  saveEditorPreferences,
  useLiveQuery,
} from "@/lib/studio-db";
import type { CodeSelectionSnippet, StudioFile } from "@/lib/studio-types";
import { SnapshotDiffDrawer } from "./SnapshotDiffDrawer";
import {
  extractSelectionSnippet,
  getLanguageExtension,
} from "./shipmap-cm-language";
import {
  createFontSizeTheme,
  createShipMapCmTheme,
  detectActiveTheme,
  observeDocumentTheme,
} from "./shipmap-cm-theme";

export interface CenterEditorPaneProps {
  exerciseId: string;
  files: StudioFile[];
  workspaceFiles: Record<string, string>;
  activeFilePath: string;
  onActiveFileChange: (path: string) => void;
  onUpdateFile: (path: string, content: string) => void;
  onReplaceWorkspaceFiles: (nextFiles: Record<string, string>) => void;
  onSendSelectionToNotes: (snippet: CodeSelectionSnippet) => void;
}

const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 20;
const DEFAULT_FONT_SIZE = 13;

function clampFontSize(value: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(value)));
}

function buildReadOnlyExtension(readOnly: boolean) {
  return [
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(!readOnly),
  ];
}

export function CenterEditorPane({
  exerciseId,
  files,
  workspaceFiles,
  activeFilePath,
  onActiveFileChange,
  onUpdateFile,
  onReplaceWorkspaceFiles,
  onSendSelectionToNotes,
}: CenterEditorPaneProps) {
  const starterFiles = useMemo(
    () => files.filter((f) => f.role === "starter"),
    [files]
  );
  const testFiles = useMemo(
    () => files.filter((f) => f.role === "test"),
    [files]
  );

  const activeFile = useMemo(
    () =>
      files.find((f) => f.path === activeFilePath) ??
      starterFiles[0] ??
      files[0],
    [files, starterFiles, activeFilePath]
  );

  const resolvedFileContent = useMemo(() => {
    if (!activeFile) return "";
    if (activeFile.readOnly) return activeFile.content;
    return workspaceFiles[activeFile.path] ?? activeFile.content;
  }, [activeFile, workspaceFiles]);

  const snapshots = useLiveQuery(
    () => listSnapshots(exerciseId),
    [exerciseId],
    []
  );

  const [vimMode, setVimMode] = useState(false);
  const [fontSize, setFontSize] = useState(DEFAULT_FONT_SIZE);
  const [snapshotDrawerOpen, setSnapshotDrawerOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);

  const themeCompartmentRef = useRef(new Compartment());
  const fontSizeCompartmentRef = useRef(new Compartment());
  const languageCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const vimCompartmentRef = useRef(new Compartment());

  const activeFileRef = useRef(activeFile);
  activeFileRef.current = activeFile;

  const onUpdateFileRef = useRef(onUpdateFile);
  onUpdateFileRef.current = onUpdateFile;

  const onSendSelectionRef = useRef(onSendSelectionToNotes);
  onSendSelectionRef.current = onSendSelectionToNotes;

  const isApplyingExternalRef = useRef(false);
  const prevActivePathRef = useRef<string | undefined>(activeFile?.path);
  const cursorMapRef = useRef<Map<string, number>>(new Map());

  const vimTouchedRef = useRef(false);
  const fontTouchedRef = useRef(false);

  const hasStarterChanges = useMemo(
    () =>
      starterFiles.some(
        (file) => (workspaceFiles[file.path] ?? file.content) !== file.content
      ),
    [starterFiles, workspaceFiles]
  );

  // Hydrate persisted editor preferences (vimMode + fontSize)
  useEffect(() => {
    let cancelled = false;
    getEditorPreferences()
      .then((prefs) => {
        if (cancelled) return;
        if (!vimTouchedRef.current) {
          setVimMode(Boolean(prefs.vimMode));
        }
        if (!fontTouchedRef.current) {
          setFontSize(clampFontSize(prefs.fontSize ?? DEFAULT_FONT_SIZE));
        }
      })
      .catch(() => {
        // Ignore IndexedDB unavailability in restricted browser contexts
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Mount CodeMirror 6 instance
  useEffect(() => {
    const host = editorHostRef.current;
    const initialFile = activeFileRef.current;
    if (!host || !initialFile) return;

    const initialDoc = initialFile.readOnly
      ? initialFile.content
      : (workspaceFiles[initialFile.path] ?? initialFile.content);

    const initialTheme = detectActiveTheme();

    const state = EditorState.create({
      doc: initialDoc,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        history(),
        bracketMatching(),
        search({ top: true }),
        highlightSelectionMatches(),
        themeCompartmentRef.current.of(createShipMapCmTheme(initialTheme)),
        fontSizeCompartmentRef.current.of(createFontSizeTheme(fontSize)),
        languageCompartmentRef.current.of(
          getLanguageExtension(initialFile.language)
        ),
        readOnlyCompartmentRef.current.of(
          buildReadOnlyExtension(initialFile.readOnly)
        ),
        vimCompartmentRef.current.of(vimMode ? vim() : []),
        Prec.high(
          keymap.of([
            {
              key: "Mod-Shift-n",
              preventDefault: true,
              run: (view) => {
                const file = activeFileRef.current;
                if (!file) return false;
                onSendSelectionRef.current(
                  extractSelectionSnippet(view, file.path, file.language)
                );
                return true;
              },
            },
          ])
        ),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          const current = activeFileRef.current;
          if (!current) return;
          cursorMapRef.current.set(
            current.path,
            update.state.selection.main.head
          );
          if (
            update.docChanged &&
            !isApplyingExternalRef.current &&
            !current.readOnly
          ) {
            onUpdateFileRef.current(current.path, update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: host,
    });
    viewRef.current = view;
    prevActivePathRef.current = initialFile.path;

    const stopThemeObserver = observeDocumentTheme((nextTheme) => {
      view.dispatch({
        effects: themeCompartmentRef.current.reconfigure(
          createShipMapCmTheme(nextTheme)
        ),
      });
    });

    return () => {
      stopThemeObserver();
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally mount CodeMirror once per component lifecycle; dynamic updates flow through compartments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure language, readOnly, and external document sync on file switch / workspace reset / revert
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeFile) return;

    const didSwitchFile = prevActivePathRef.current !== activeFile.path;
    const currentDoc = view.state.doc.toString();

    const effects = didSwitchFile
      ? [
          languageCompartmentRef.current.reconfigure(
            getLanguageExtension(activeFile.language)
          ),
          readOnlyCompartmentRef.current.reconfigure(
            buildReadOnlyExtension(activeFile.readOnly)
          ),
        ]
      : [];

    const docDiffers = currentDoc !== resolvedFileContent;

    if (!didSwitchFile && !docDiffers) {
      return;
    }

    const savedOffset = didSwitchFile
      ? (cursorMapRef.current.get(activeFile.path) ?? 0)
      : view.state.selection.main.head;
    const clampedOffset = Math.min(savedOffset, resolvedFileContent.length);

    isApplyingExternalRef.current = true;
    try {
      view.dispatch({
        changes: docDiffers
          ? { from: 0, to: currentDoc.length, insert: resolvedFileContent }
          : undefined,
        selection: docDiffers ? { anchor: clampedOffset } : undefined,
        effects: effects.length > 0 ? effects : undefined,
        scrollIntoView: didSwitchFile,
      });
      prevActivePathRef.current = activeFile.path;
    } finally {
      isApplyingExternalRef.current = false;
    }
  }, [activeFile, resolvedFileContent]);

  // Reconfigure Vim compartment when vimMode changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: vimCompartmentRef.current.reconfigure(vimMode ? vim() : []),
    });
  }, [vimMode]);

  // Reconfigure font-size compartment when fontSize changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: fontSizeCompartmentRef.current.reconfigure(
        createFontSizeTheme(fontSize)
      ),
    });
  }, [fontSize]);

  const handleToggleVim = useCallback(() => {
    vimTouchedRef.current = true;
    setVimMode((prev) => {
      const next = !prev;
      void saveEditorPreferences({ vimMode: next }).catch(() => {});
      return next;
    });
  }, []);

  const handleAdjustFontSize = useCallback((delta: number) => {
    fontTouchedRef.current = true;
    setFontSize((prev) => {
      const next = clampFontSize(prev + delta);
      if (next !== prev) {
        void saveEditorPreferences({ fontSize: next }).catch(() => {});
      }
      return next;
    });
  }, []);

  const handleSendSelectionClick = useCallback(() => {
    const view = viewRef.current;
    const current = activeFileRef.current;
    if (!view || !current) return;
    onSendSelectionRef.current(
      extractSelectionSnippet(view, current.path, current.language)
    );
  }, []);

  const handleConfirmReset = useCallback(async () => {
    if (isResetting) return;
    setIsResetting(true);
    try {
      const currentStarterMap: Record<string, string> = {};
      const originalStarterMap: Record<string, string> = {};

      for (const file of starterFiles) {
        currentStarterMap[file.path] =
          workspaceFiles[file.path] ?? file.content;
        originalStarterMap[file.path] = file.content;
      }

      if (hasStarterChanges) {
        await createSnapshot(
          exerciseId,
          "Pre-reset backup",
          currentStarterMap
        );
      }

      onReplaceWorkspaceFiles(originalStarterMap);
      setResetDialogOpen(false);
    } finally {
      setIsResetting(false);
    }
  }, [
    isResetting,
    starterFiles,
    workspaceFiles,
    hasStarterChanges,
    exerciseId,
    onReplaceWorkspaceFiles,
  ]);

  if (!activeFile) {
    return (
      <section className="flex h-full min-h-[16rem] items-center justify-center bg-surface p-6 text-xs text-ink-muted">
        No exercise files available.
      </section>
    );
  }

  return (
    <section
      aria-label="Code editor workspace"
      className="flex h-full min-h-0 min-w-0 flex-col bg-surface"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Vim / Standard toggle */}
          <button
            type="button"
            onClick={handleToggleVim}
            aria-pressed={vimMode}
            aria-label={
              vimMode
                ? "Disable Vim mode and switch to Standard mode"
                : "Enable Vim keybindings mode"
            }
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-xs font-medium transition-colors ${
              vimMode
                ? "border-accent bg-accent-subtle text-accent"
                : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span
              data-testid="vim-mode-badge"
              className="rounded-[4px] border border-hairline bg-canvas px-1 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-ink"
            >
              {vimMode ? "VIM" : "STD"}
            </span>
          </button>

          {/* Font size A- / A+ */}
          <div
            className="inline-flex items-center rounded-[6px] border border-hairline bg-surface"
            role="group"
            aria-label="Editor font size"
          >
            <button
              type="button"
              onClick={() => handleAdjustFontSize(-1)}
              disabled={fontSize <= MIN_FONT_SIZE}
              aria-label="Decrease editor font size"
              className="px-2 py-1 font-mono text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              A-
            </button>
            <span className="border-x border-hairline px-1.5 py-1 font-mono text-[11px] tabular-nums text-ink-muted">
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={() => handleAdjustFontSize(1)}
              disabled={fontSize >= MAX_FONT_SIZE}
              aria-label="Increase editor font size"
              className="px-2 py-1 font-mono text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              A+
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Send Selection to Notes */}
          <button
            type="button"
            onClick={handleSendSelectionClick}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          >
            <NotebookPen className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>Send to Notes</span>
            <kbd className="hidden rounded-[4px] border border-hairline bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
              ⌘⇧N
            </kbd>
          </button>

          {/* Snapshots & Diff */}
          <button
            type="button"
            onClick={() => setSnapshotDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          >
            <GitCompareArrows
              className="h-3.5 w-3.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span>Snapshots</span>
            {snapshots.length > 0 ? (
              <span className="rounded-[4px] border border-hairline bg-subtle px-1 py-0.5 font-mono text-[10px] tabular-nums text-ink">
                {snapshots.length}
              </span>
            ) : null}
          </button>

          {/* Reset to Starter */}
          <button
            type="button"
            onClick={() => setResetDialogOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-fail hover:text-fail"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* File Explorer Tabs (Starter + Read-only Tests) */}
      <div
        role="tablist"
        aria-label="Exercise workspace files"
        className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-canvas px-3 py-2"
      >
        {starterFiles.map((file) => {
          const isActive = file.path === activeFile.path;
          const isDirty =
            (workspaceFiles[file.path] ?? file.content) !== file.content;
          return (
            <button
              key={file.path}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onActiveFileChange(file.path)}
              title={
                isDirty
                  ? `${file.path} (modified from starter)`
                  : file.path
              }
              className={`inline-flex max-w-full items-center gap-1.5 whitespace-normal break-all rounded-[6px] border px-2.5 py-1 text-left font-mono text-xs transition-colors ${
                isActive
                  ? "border-accent bg-accent-subtle font-medium text-accent"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              <FileCode2
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{file.name}</span>
              {isDirty ? (
                <>
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Modified</span>
                </>
              ) : null}
            </button>
          );
        })}

        {testFiles.map((file) => {
          const isActive = file.path === activeFile.path;
          return (
            <button
              key={file.path}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onActiveFileChange(file.path)}
              title={`${file.path} (Read-only test file)`}
              className={`inline-flex max-w-full items-center gap-1.5 whitespace-normal break-all rounded-[6px] border px-2.5 py-1 text-left font-mono text-xs transition-colors ${
                isActive
                  ? "border-accent bg-accent-subtle font-medium text-accent"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              <Lock
                className="h-3 w-3 shrink-0 text-ink-muted"
                aria-hidden="true"
              />
              <span>{file.name}</span>
              <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                Read-only
              </span>
            </button>
          );
        })}
      </div>

      {/* Read-only Indicator Banner */}
      {activeFile.readOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-3 py-1.5 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0 text-warn" aria-hidden="true" />
            <span>
              Read-only verification test (
              <code className="font-mono text-ink">{activeFile.path}</code>).
              Edit starter files to satisfy these tests.
            </span>
          </span>
        </div>
      ) : null}

      {/* CodeMirror 6 Mount Surface */}
      <div
        ref={editorHostRef}
        data-testid="codemirror-editor"
        data-active-file={activeFile.path}
        data-vim-mode={vimMode ? "true" : "false"}
        data-readonly={activeFile.readOnly ? "true" : "false"}
        className="min-h-[18rem] min-w-0 flex-1 overflow-hidden bg-surface"
      />

      {/* Footer status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-canvas px-3 py-1 font-mono text-[11px] text-ink-muted">
        <span className="break-all">{activeFile.path}</span>
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span>{activeFile.language}</span>
          <span>·</span>
          <span>{activeFile.readOnly ? "Read-only" : "Editable"}</span>
          <span>·</span>
          <span>{vimMode ? "Vim" : "Standard"}</span>
        </div>
      </div>

      {/* Snapshot & Diff Drawer */}
      <SnapshotDiffDrawer
        open={snapshotDrawerOpen}
        onOpenChange={setSnapshotDrawerOpen}
        exerciseId={exerciseId}
        starterFiles={starterFiles}
        workspaceFiles={workspaceFiles}
        activeFilePath={activeFile.path}
        onReplaceWorkspaceFiles={onReplaceWorkspaceFiles}
      />

      {/* Reset to Starter Confirmation Dialog */}
      <Dialog.Root open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[8px] border border-border-strong bg-surface p-5 text-ink"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-warn"
                  aria-hidden="true"
                />
                <Dialog.Title className="text-base font-semibold text-ink">
                  Reset starter files?
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close reset confirmation"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-hairline text-ink-secondary hover:bg-subtle hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              This will restore all starter files for{" "}
              <code className="font-mono text-xs text-ink">{exerciseId}</code>{" "}
              back to their original template.
            </p>
            {hasStarterChanges ? (
              <p className="mt-2 rounded-[6px] border border-hairline bg-canvas px-3 py-2 text-xs text-ink-secondary">
                Your current edits will be saved automatically as a{" "}
                <strong className="font-medium text-ink">
                  &ldquo;Pre-reset backup&rdquo;
                </strong>{" "}
                snapshot before resetting so you can inspect or restore them
                later.
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => void handleConfirmReset()}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail bg-fail px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isResetting ? "Resetting..." : "Reset to Starter"}
                </span>
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
