"use client";

import { useEffect, useMemo, useState } from "react";
import { lineNumbers } from "@codemirror/view";
import { MergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Camera,
  FileCode2,
  GitCompareArrows,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  createSnapshot,
  deleteSnapshot,
  listSnapshots,
  useLiveQuery,
} from "@/lib/studio-db";
import type { StudioFile } from "@/lib/studio-types";
import { getLanguageExtension } from "./shipmap-cm-language";
import {
  createFontSizeTheme,
  createShipMapCmTheme,
  detectActiveTheme,
  observeDocumentTheme,
  type ThemeMode,
} from "./shipmap-cm-theme";

export interface SnapshotDiffDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exerciseId: string;
  starterFiles: StudioFile[];
  workspaceFiles: Record<string, string>;
  activeFilePath: string;
  onReplaceWorkspaceFiles: (nextFiles: Record<string, string>) => void;
}

function formatSnapshotTimestamp(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function SnapshotDiffDrawer({
  open,
  onOpenChange,
  exerciseId,
  starterFiles,
  workspaceFiles,
  activeFilePath,
  onReplaceWorkspaceFiles,
}: SnapshotDiffDrawerProps) {
  const rawSnapshots = useLiveQuery(
    () => listSnapshots(exerciseId),
    [exerciseId],
    []
  );

  const snapshots = useMemo(
    () => [...rawSnapshots].sort((a, b) => b.createdAt - a.createdAt),
    [rawSnapshots]
  );

  const [snapshotName, setSnapshotName] = useState("");
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<number | null>(
    null
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>(() => {
    const activeStarter = starterFiles.find((f) => f.path === activeFilePath);
    return activeStarter?.path ?? starterFiles[0]?.path ?? "";
  });
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [mergeContainer, setMergeContainer] = useState<HTMLDivElement | null>(
    null
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    detectActiveTheme()
  );

  useEffect(() => {
    setThemeMode(detectActiveTheme());
    return observeDocumentTheme(setThemeMode);
  }, []);

  useEffect(() => {
    if (!open) return;
    const activeStarter = starterFiles.find((f) => f.path === activeFilePath);
    if (activeStarter) {
      setSelectedFilePath(activeStarter.path);
    } else if (
      !starterFiles.some((f) => f.path === selectedFilePath) &&
      starterFiles[0]
    ) {
      setSelectedFilePath(starterFiles[0].path);
    }
  }, [open, activeFilePath, starterFiles, selectedFilePath]);

  useEffect(() => {
    if (snapshots.length === 0) {
      setSelectedSnapshotId(null);
      return;
    }
    if (
      selectedSnapshotId === null ||
      !snapshots.some((s) => s.id === selectedSnapshotId)
    ) {
      setSelectedSnapshotId(snapshots[0]?.id ?? null);
    }
  }, [snapshots, selectedSnapshotId]);

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapshotId) ?? snapshots[0] ?? null,
    [snapshots, selectedSnapshotId]
  );

  const selectedStarterFile = useMemo(
    () =>
      starterFiles.find((f) => f.path === selectedFilePath) ??
      starterFiles[0] ??
      null,
    [starterFiles, selectedFilePath]
  );

  const snapshotContent = useMemo(() => {
    if (!selectedSnapshot || !selectedStarterFile) return "";
    return (
      selectedSnapshot.files[selectedStarterFile.path] ??
      selectedStarterFile.content
    );
  }, [selectedSnapshot, selectedStarterFile]);

  const currentContent = useMemo(() => {
    if (!selectedStarterFile) return "";
    return (
      workspaceFiles[selectedStarterFile.path] ?? selectedStarterFile.content
    );
  }, [workspaceFiles, selectedStarterFile]);

  useEffect(() => {
    if (!open || !mergeContainer || !selectedSnapshot || !selectedStarterFile) {
      return;
    }

    mergeContainer.replaceChildren();

    const languageExtension = getLanguageExtension(
      selectedStarterFile.language
    );
    const sharedExtensions = [
      lineNumbers(),
      languageExtension,
      createShipMapCmTheme(themeMode),
      createFontSizeTheme(12),
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
    ];

    const mergeView = new MergeView({
      a: {
        doc: snapshotContent,
        extensions: sharedExtensions,
      },
      b: {
        doc: currentContent,
        extensions: sharedExtensions,
      },
      parent: mergeContainer,
      highlightChanges: true,
      gutter: true,
    });

    return () => {
      mergeView.destroy();
    };
  }, [
    open,
    mergeContainer,
    selectedSnapshot,
    selectedStarterFile,
    snapshotContent,
    currentContent,
    themeMode,
  ]);

  async function handleSaveSnapshot(event: React.FormEvent) {
    event.preventDefault();
    if (isSaving) return;

    const starterPayload: Record<string, string> = {};
    for (const file of starterFiles) {
      starterPayload[file.path] = workspaceFiles[file.path] ?? file.content;
    }

    const label =
      snapshotName.trim() ||
      `Checkpoint ${new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })}`;

    setIsSaving(true);
    setStatusMessage(null);
    try {
      const createdId = await createSnapshot(exerciseId, label, starterPayload);
      setSnapshotName("");
      setSelectedSnapshotId(createdId);
      setStatusMessage(`Saved snapshot "${label}".`);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteSnapshot(id: number | undefined) {
    if (typeof id !== "number") return;
    await deleteSnapshot(id);
    setStatusMessage("Snapshot deleted.");
  }

  function handleRevertToSnapshot() {
    if (!selectedSnapshot) return;
    const nextWorkspace: Record<string, string> = {};
    for (const file of starterFiles) {
      nextWorkspace[file.path] =
        selectedSnapshot.files[file.path] ?? file.content;
    }
    onReplaceWorkspaceFiles(nextWorkspace);
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-3 z-50 flex flex-col overflow-hidden rounded-[8px] border border-border-strong bg-surface text-ink sm:inset-6 lg:inset-10"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <GitCompareArrows
                  className="h-4 w-4 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <Dialog.Title className="text-sm font-semibold text-ink sm:text-base">
                  Workspace Snapshots &amp; Diff
                </Dialog.Title>
                <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                  {snapshots.length} saved
                </span>
              </div>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Save local checkpoints in IndexedDB, inspect line-by-line diffs,
                and revert in one click.
              </p>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close snapshots drawer"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-surface text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Save new snapshot bar */}
          <form
            onSubmit={handleSaveSnapshot}
            className="flex flex-wrap items-center gap-2 border-b border-hairline bg-surface px-4 py-2.5"
          >
            <input
              type="text"
              value={snapshotName}
              onChange={(e) => setSnapshotName(e.target.value)}
              placeholder="Checkpoint name (e.g. Before refactor)"
              aria-label="Snapshot name"
              className="min-w-[12rem] flex-1 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isSaving ? "Saving..." : "Save Snapshot"}</span>
            </button>
            {statusMessage ? (
              <span className="font-mono text-[11px] text-pass" role="status">
                {statusMessage}
              </span>
            ) : null}
          </form>

          {/* Body: Snapshot list + MergeView diff */}
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
            {/* Snapshot list */}
            <aside
              aria-label="Saved snapshots"
              className="flex min-h-0 flex-col border-b border-hairline bg-canvas lg:col-span-4 lg:border-b-0 lg:border-r"
            >
              <div className="border-b border-hairline px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Saved Checkpoints
              </div>
              <div className="max-h-48 space-y-1.5 overflow-y-auto p-2.5 lg:max-h-none lg:flex-1">
                {snapshots.length === 0 ? (
                  <div className="rounded-[6px] border border-dashed border-hairline bg-surface p-4 text-center text-xs text-ink-muted">
                    No snapshots saved for this exercise yet. Save a checkpoint
                    above before trying a risky refactor.
                  </div>
                ) : (
                  snapshots.map((snap) => {
                    const isSelected = selectedSnapshot?.id === snap.id;
                    return (
                      <div
                        key={snap.id ?? `${snap.name}-${snap.createdAt}`}
                        className={`flex items-start justify-between gap-2 rounded-[6px] border p-2 transition-colors ${
                          isSelected
                            ? "border-accent bg-accent-subtle"
                            : "border-hairline bg-surface hover:border-border-strong"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedSnapshotId(snap.id ?? null)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="break-words text-xs font-medium text-ink">
                            {snap.name}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                            {formatSnapshotTimestamp(snap.createdAt)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snap.id)}
                          aria-label={`Delete snapshot ${snap.name}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-canvas text-ink-muted transition-colors hover:border-fail hover:text-fail"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Diff inspection pane */}
            <section
              aria-label="Side-by-side snapshot diff"
              className="flex min-h-0 flex-col lg:col-span-8"
            >
              {/* File selector + Revert CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <FileCode2
                    className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                    aria-hidden="true"
                  />
                  {starterFiles.map((file) => {
                    const isFileActive = selectedStarterFile?.path === file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedFilePath(file.path)}
                        className={`rounded-[6px] border px-2 py-1 font-mono text-[11px] transition-colors ${
                          isFileActive
                            ? "border-accent bg-accent-subtle font-medium text-accent"
                            : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
                        }`}
                      >
                        {file.name}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!selectedSnapshot}
                  onClick={handleRevertToSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RotateCcw
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Revert Workspace to Snapshot</span>
                </button>
              </div>

              {selectedSnapshot ? (
                <>
                  <div className="grid grid-cols-2 border-b border-hairline bg-canvas font-mono text-[11px] text-ink-secondary">
                    <div className="border-r border-hairline px-3 py-1.5 break-words">
                      Snapshot: <span className="text-ink">{selectedSnapshot.name}</span>
                    </div>
                    <div className="px-3 py-1.5 break-words">
                      Current Workspace:{" "}
                      <span className="text-ink">
                        {selectedStarterFile?.path ?? ""}
                      </span>
                    </div>
                  </div>
                  <div
                    ref={setMergeContainer}
                    data-testid="snapshot-merge-view"
                    className="min-h-[16rem] flex-1 overflow-auto bg-surface"
                  />
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-ink-muted">
                  Save or select a snapshot to inspect a side-by-side diff
                  against your current workspace.
                </div>
              )}
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
