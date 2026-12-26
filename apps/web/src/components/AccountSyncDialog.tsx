"use client";

import { useCallback, useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  Download,
  Github,
  HardDrive,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Trash2,
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  AUTH_CHANGE_EVENT,
  ApiError,
  apiFsrsCardToLocal,
  createSnapshotRemote,
  deleteAccount,
  exportAccountJson,
  getApiBaseUrl,
  getAuthMe,
  getGithubOAuthStatus,
  hasSessionHint,
  isApiConfigured,
  loginAccount,
  logoutAccount,
  putNoteRemote,
  putProgressRemote,
  putWorkspaceRemote,
  registerAccount,
  syncFsrsCardsRemote,
  type ApiUser,
  type GithubOAuthStatus,
} from "@/lib/api-client";
import {
  exportLocalBackupJson,
  getLocalDataSummary,
  listAllFsrsCards,
  listAllNotes,
  listAllRuntimeStates,
  listAllSnapshots,
  listAllWorkspaces,
  mapBackendStatusToLocal,
  mapLocalStatusToBackend,
  markSnapshotSynced,
  upsertSyncedFsrsCards,
  upsertSyncedNote,
  upsertSyncedRuntimeState,
  upsertSyncedSnapshot,
  upsertSyncedWorkspace,
  type LocalDataSummary,
} from "@/lib/studio-db";

const EMPTY_SUMMARY: LocalDataSummary = {
  workspaces: 0,
  snapshots: 0,
  notes: 0,
  quizProgress: 0,
  fsrsCards: 0,
  localDiscussions: 0,
  pdfBindings: 0,
  runtimeStates: 0,
};

interface SyncReport {
  pushedItems: number;
  pulledItems: number;
  conflicts: number;
  completedAt: string;
}

function triggerJsonDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AccountSyncDialog() {
  const apiConfigured = isApiConfigured();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<LocalDataSummary>(EMPTY_SUMMARY);
  const [user, setUser] = useState<ApiUser | null>(null);
  const [githubStatus, setGithubStatus] = useState<GithubOAuthStatus>({
    configured: false,
    login_url: null,
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);

  const refreshSummary = useCallback(async () => {
    try {
      const next = await getLocalDataSummary();
      setSummary(next);
    } catch {
      // ignore IndexedDB unavailable in restricted environments
    }
  }, []);

  const refreshAuthIfHinted = useCallback(async () => {
    if (!apiConfigured || !hasSessionHint()) {
      setUser(null);
      return;
    }
    setAuthLoading(true);
    try {
      const me = await getAuthMe();
      setUser(me);
    } catch {
      // keep silent on initial hinted check
    } finally {
      setAuthLoading(false);
    }
  }, [apiConfigured]);

  // Lazy auth check on mount ONLY when local session hint exists
  useEffect(() => {
    void refreshAuthIfHinted();
    const handleAuthEvent = () => {
      if (!hasSessionHint()) {
        setUser(null);
      } else {
        void refreshAuthIfHinted();
      }
    };
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthEvent);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthEvent);
  }, [refreshAuthIfHinted]);

  // Refresh local summary & optional remote status when dialog opens
  useEffect(() => {
    if (!open) {
      setConfirmDelete(false);
      return;
    }
    void refreshSummary();
    if (!apiConfigured) return;

    let cancelled = false;
    setAuthLoading(true);
    void Promise.all([
      getAuthMe().catch(() => null),
      getGithubOAuthStatus().catch(() => ({
        configured: false,
        login_url: null,
      })),
    ])
      .then(([me, gh]) => {
        if (cancelled) return;
        setUser(me);
        setGithubStatus(gh);
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, apiConfigured, refreshSummary]);

  async function handleExportLocalBackup() {
    setErrorMessage(null);
    try {
      const json = await exportLocalBackupJson();
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(`shipmap-local-backup-${dateStr}.json`, json);
      setStatusMessage("Local IndexedDB backup downloaded.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to export local backup."
      );
    }
  }

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiConfigured || submitting) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setSubmitting(true);

    try {
      const trimmedUser = username.trim();
      const loggedIn =
        authMode === "register"
          ? await registerAccount(trimmedUser, password)
          : await loginAccount(trimmedUser, password);
      setUser(loggedIn);
      setPassword("");
      setStatusMessage(
        authMode === "register"
          ? `Registered and signed in as @${loggedIn.username}.`
          : `Signed in as @${loggedIn.username}.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to reach authentication service.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSyncLocalProgress() {
    if (!apiConfigured || !user || syncing) return;
    setSyncing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    let pushedItems = 0;
    let pulledItems = 0;
    let conflicts = 0;

    try {
      const [localWorkspaces, localSnapshots, localNotes, localRuntime, localFsrs] =
        await Promise.all([
          listAllWorkspaces(),
          listAllSnapshots(),
          listAllNotes(),
          listAllRuntimeStates(),
          listAllFsrsCards(),
        ]);

      const localWorkspaceByEx = new Map(
        localWorkspaces.map((ws) => [ws.exerciseId, ws])
      );
      const localNoteByKey = new Map(
        localNotes.map((note) => [note.exerciseId, note])
      );
      const localRuntimeByEx = new Map(
        localRuntime.map((rt) => [rt.exerciseId, rt])
      );
      const localFsrsByQid = new Map(
        localFsrs.map((card) => [card.quizItemId, card])
      );
      const workspaceExerciseIds = new Set<string>();

      // 1. Push local Workspaces (LWW)
      for (const ws of localWorkspaces) {
        workspaceExerciseIds.add(ws.exerciseId);
        const res = await putWorkspaceRemote(ws.exerciseId, {
          files: ws.files,
          active_file_path: ws.activeFilePath,
          updated_at: new Date(ws.updatedAt).toISOString(),
        });
        if (res.applied) {
          pushedItems += 1;
        }
        if (res.conflict) {
          conflicts += 1;
          if (!res.applied) {
            await upsertSyncedWorkspace({
              exerciseId: res.workspace.exercise_id,
              files: res.workspace.files,
              activeFilePath: res.workspace.active_file_path,
              updatedAt: Date.parse(res.workspace.updated_at),
            });
            pulledItems += 1;
          }
        }
      }

      // 2. Push local Snapshots (preserve created_at & serverId idempotency)
      for (const snap of localSnapshots) {
        workspaceExerciseIds.add(snap.exerciseId);
        if (!snap.serverId) {
          const res = await createSnapshotRemote(snap.exerciseId, {
            name: snap.name,
            files: snap.files,
            created_at: new Date(snap.createdAt).toISOString(),
            client_snapshot_id:
              snap.id !== undefined ? String(snap.id) : null,
          });
          if (snap.id !== undefined) {
            await markSnapshotSynced(snap.id, res.snapshot.id);
          }
          if (res.created) pushedItems += 1;
        }
      }

      // 3. Push local Notes (LWW)
      for (const note of localNotes) {
        const res = await putNoteRemote(note.exerciseId, {
          project_id: note.projectId,
          markdown: note.markdown,
          updated_at: new Date(note.updatedAt).toISOString(),
        });
        if (res.applied) {
          pushedItems += 1;
        }
        if (res.conflict) {
          conflicts += 1;
          if (!res.applied) {
            await upsertSyncedNote({
              exerciseId: res.note.exercise_id,
              projectId: res.note.project_id,
              markdown: res.note.markdown,
              updatedAt: Date.parse(res.note.updated_at),
            });
            pulledItems += 1;
          }
        }
      }

      // 4. Push local Runtime Progress (bidirectional mapping + LWW)
      for (const rt of localRuntime) {
        const hasActivity =
          rt.checkedRubricIndices.length > 0 ||
          workspaceExerciseIds.has(rt.exerciseId);
        const res = await putProgressRemote(rt.exerciseId, {
          status: mapLocalStatusToBackend(rt.lastStatus, hasActivity),
          checked_rubric_indices: rt.checkedRubricIndices,
          last_duration_ms: rt.lastDurationMs ?? null,
          updated_at: new Date(rt.updatedAt).toISOString(),
        });
        if (res.applied) pushedItems += 1;
        if (res.conflict) conflicts += 1;
      }

      // 5. Push local FSRS Cards (bulk LWW)
      const fsrsRes = await syncFsrsCardsRemote(localFsrs);
      pushedItems += fsrsRes.applied_count;
      conflicts += fsrsRes.conflict_count;
      if (fsrsRes.cards.length > 0) {
        await upsertSyncedFsrsCards(fsrsRes.cards.map(apiFsrsCardToLocal));
      }

      // 6. Pull full remote account state via GET /api/v1/auth/export so fresh
      //    browsers / devices receive all remote-only workspaces, snapshots,
      //    notes, progress, and non-due FSRS cards.
      const remoteExport = await exportAccountJson();

      for (const rw of remoteExport.workspaces ?? []) {
        const remoteUpdatedAt = Date.parse(rw.updated_at);
        const existingLocal = localWorkspaceByEx.get(rw.exercise_id);
        await upsertSyncedWorkspace({
          exerciseId: rw.exercise_id,
          files: rw.files,
          activeFilePath: rw.active_file_path,
          updatedAt: remoteUpdatedAt,
        });
        if (!existingLocal || remoteUpdatedAt > existingLocal.updatedAt) {
          pulledItems += 1;
        }
      }

      for (const rs of remoteExport.snapshots ?? []) {
        const remoteCreatedAt = Date.parse(rs.created_at);
        const alreadyLocal = localSnapshots.some(
          (item) =>
            item.serverId === rs.id ||
            (item.exerciseId === rs.exercise_id &&
              item.name === rs.name &&
              item.createdAt === remoteCreatedAt)
        );
        await upsertSyncedSnapshot({
          serverId: rs.id,
          exerciseId: rs.exercise_id,
          name: rs.name,
          files: rs.files,
          createdAt: remoteCreatedAt,
        });
        if (!alreadyLocal) {
          pulledItems += 1;
        }
      }

      for (const rn of remoteExport.notes ?? []) {
        const remoteUpdatedAt = Date.parse(rn.updated_at);
        const existingLocal = localNoteByKey.get(rn.exercise_id);
        await upsertSyncedNote({
          exerciseId: rn.exercise_id,
          projectId: rn.project_id,
          markdown: rn.markdown,
          updatedAt: remoteUpdatedAt,
        });
        if (!existingLocal || remoteUpdatedAt > existingLocal.updatedAt) {
          pulledItems += 1;
        }
      }

      for (const rp of remoteExport.progress ?? []) {
        const remoteUpdatedAt = Date.parse(rp.updated_at);
        const existingLocal = localRuntimeByEx.get(rp.exercise_id);
        await upsertSyncedRuntimeState({
          exerciseId: rp.exercise_id,
          checkedRubricIndices: rp.checked_rubric_indices ?? [],
          lastStatus: mapBackendStatusToLocal(
            rp.status,
            existingLocal?.lastStatus
          ),
          lastDurationMs: rp.last_duration_ms ?? undefined,
          updatedAt: remoteUpdatedAt,
        });
        if (!existingLocal || remoteUpdatedAt > existingLocal.updatedAt) {
          pulledItems += 1;
        }
      }

      const exportedFsrsCards = (remoteExport.fsrs_cards ?? []).map(
        apiFsrsCardToLocal
      );
      if (exportedFsrsCards.length > 0) {
        await upsertSyncedFsrsCards(exportedFsrsCards);
        for (const card of exportedFsrsCards) {
          const existingLocal = localFsrsByQid.get(card.quizItemId);
          if (!existingLocal || card.updatedAt > existingLocal.updatedAt) {
            pulledItems += 1;
          }
        }
      }

      await refreshSummary();
      setSyncReport({
        pushedItems,
        pulledItems,
        conflicts,
        completedAt: new Date().toLocaleTimeString(),
      });
      setStatusMessage("Local progress reconciled with cloud account.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Sync failed before completing. Local data remains intact."
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleExportAccountJson() {
    setErrorMessage(null);
    try {
      const payload = await exportAccountJson();
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(
        `shipmap-account-export-${dateStr}.json`,
        JSON.stringify(payload, null, 2)
      );
      setStatusMessage("Account export JSON downloaded.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Failed to export account JSON."
      );
    }
  }

  async function handleSignOut() {
    setErrorMessage(null);
    try {
      await logoutAccount();
      setUser(null);
      setSyncReport(null);
      setStatusMessage("Signed out. Local IndexedDB data remains available.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Sign out failed."
      );
    }
  }

  async function handleDeleteAccount() {
    setErrorMessage(null);
    try {
      await deleteAccount();
      setUser(null);
      setConfirmDelete(false);
      setSyncReport(null);
      setStatusMessage(
        "Cloud account deleted. Local browser storage was preserved."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Account deletion failed."
      );
    }
  }

  const githubLoginHref =
    githubStatus.configured && githubStatus.login_url
      ? `${getApiBaseUrl()}${githubStatus.login_url}?redirect_to=${encodeURIComponent(
          typeof window !== "undefined" ? window.location.pathname : "/"
        )}`
      : null;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          data-testid="account-dialog-trigger"
          aria-label="Account and local data sync"
          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
        >
          <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {user ? `@${user.username}` : "Account"}
          </span>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          data-testid="account-sync-dialog"
          className="fixed left-1/2 top-[8vh] z-50 max-h-[84vh] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 overflow-y-auto rounded-[8px] border border-border-strong bg-surface text-ink shadow-lg"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-hairline px-4 py-3">
            <div>
              <Dialog.Title className="text-sm font-semibold text-ink">
                Local Data &amp; Account Sync
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-ink-secondary">
                Workspaces, notes, and FSRS reviews persist locally first in
                IndexedDB.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close account dialog"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-hairline text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="space-y-4 p-4 text-xs">
            {/* Feedback Banners */}
            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[6px] border border-fail/40 bg-canvas p-2.5 text-fail"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {statusMessage ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[6px] border border-pass/40 bg-canvas p-2.5 text-pass"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{statusMessage}</span>
              </div>
            ) : null}

            {/* Section 1: Local-First IndexedDB Summary (Always Available) */}
            <section
              aria-label="Local browser storage summary"
              data-testid="local-data-summary"
              className="rounded-[8px] border border-hairline bg-canvas p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Local-First IndexedDB</span>
                </div>
                <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                  Offline Ready
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">Workspaces</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.workspaces}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">Snapshots</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.snapshots}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">Notes</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.notes}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">FSRS Cards</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.fsrsCards}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">Discussions</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.localDiscussions}
                  </dd>
                </div>
                <div className="rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5">
                  <dt className="text-[11px] text-ink-muted">Verified States</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                    {summary.runtimeStates}
                  </dd>
                </div>
              </dl>

              <div className="mt-3">
                <button
                  type="button"
                  data-testid="export-local-backup-btn"
                  onClick={() => void handleExportLocalBackup()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Export Local Backup (JSON)</span>
                </button>
              </div>
            </section>

            {/* Section 2: Cloud Sync & Auth */}
            {!apiConfigured ? (
              <section
                data-testid="no-cloud-api-notice"
                aria-label="Cloud API status"
                className="rounded-[8px] border border-hairline bg-canvas p-3.5"
              >
                <div className="flex items-center gap-2 font-medium text-ink">
                  <CloudOff
                    className="h-4 w-4 shrink-0 text-ink-muted"
                    aria-hidden="true"
                  />
                  <span>Local-First Mode (No Cloud API Configured)</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-ink-secondary">
                  This deployment runs entirely in guest offline mode with zero
                  cloud API requests. Use Export Local Backup above to save a
                  portable JSON copy of your workspaces, notes, and FSRS
                  history.
                </p>
              </section>
            ) : authLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-[8px] border border-hairline bg-canvas p-4 text-ink-secondary">
                <Loader2
                  className="h-4 w-4 animate-spin text-accent"
                  aria-hidden="true"
                />
                <span>Checking session...</span>
              </div>
            ) : user ? (
              <section
                data-testid="account-signed-in-panel"
                aria-label="Signed-in account controls"
                className="space-y-3 rounded-[8px] border border-hairline bg-canvas p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Connected Account
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-ink">
                      @{user.username}
                    </div>
                  </div>
                  <span className="rounded-[4px] border border-pass/40 bg-surface px-2 py-0.5 font-mono text-[10px] text-pass">
                    Cloud Sync Active
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="sync-local-progress-btn"
                    disabled={syncing}
                    onClick={() => void handleSyncLocalProgress()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {syncing ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {syncing ? "Syncing..." : "Sync Local Progress (LWW)"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="export-account-json-btn"
                    onClick={() => void handleExportAccountJson()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export Account JSON</span>
                  </button>
                </div>

                {syncReport ? (
                  <div
                    data-testid="sync-report-summary"
                    className="rounded-[6px] border border-hairline bg-surface p-2.5 font-mono text-[11px] tabular-nums text-ink-secondary"
                  >
                    Synced at {syncReport.completedAt} · Pushed{" "}
                    {syncReport.pushedItems} · Pulled {syncReport.pulledItems}{" "}
                    · LWW Conflicts {syncReport.conflicts}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5">
                  <button
                    type="button"
                    data-testid="sign-out-btn"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      data-testid="delete-account-btn"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-fail/40 bg-surface px-2.5 py-1 text-xs font-medium text-fail hover:bg-subtle"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete Account</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="confirm-delete-account-btn"
                        onClick={() => void handleDeleteAccount()}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-fail bg-fail px-2.5 py-1 text-xs font-medium text-accent-ink"
                      >
                        <span>Confirm Delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-[6px] border border-hairline bg-surface px-2 py-1 text-xs text-ink-secondary"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <section
                data-testid="account-auth-form-panel"
                aria-label="Sign in or register"
                className="space-y-3 rounded-[8px] border border-hairline bg-canvas p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Cloud Account Sync
                  </span>
                  <div
                    role="group"
                    aria-label="Authentication mode"
                    className="flex items-center gap-1"
                  >
                    <button
                      type="button"
                      aria-pressed={authMode === "login"}
                      onClick={() => setAuthMode("login")}
                      className={`rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${
                        authMode === "login"
                          ? "border-accent bg-accent-subtle text-accent"
                          : "border-hairline bg-surface text-ink-secondary"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      aria-pressed={authMode === "register"}
                      onClick={() => setAuthMode("register")}
                      className={`rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${
                        authMode === "register"
                          ? "border-accent bg-accent-subtle text-accent"
                          : "border-hairline bg-surface text-ink-secondary"
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handleAuthSubmit(e)}
                  className="space-y-2.5"
                >
                  <div>
                    <label
                      htmlFor="shipmap-auth-username"
                      className="mb-1 block text-[11px] font-medium text-ink-secondary"
                    >
                      Username
                    </label>
                    <input
                      id="shipmap-auth-username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={64}
                      pattern="[a-zA-Z0-9_-]{3,64}"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="engineer_handle"
                      autoComplete="username"
                      className="w-full rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="shipmap-auth-password"
                      className="mb-1 block text-[11px] font-medium text-ink-secondary"
                    >
                      Password (8+ characters)
                    </label>
                    <input
                      id="shipmap-auth-password"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={
                        authMode === "register"
                          ? "new-password"
                          : "current-password"
                      }
                      className="w-full rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="auth-submit-btn"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : authMode === "register" ? (
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {authMode === "register" ? "Create Account" : "Sign In"}
                    </span>
                  </button>
                </form>

                {githubLoginHref ? (
                  <a
                    href={githubLoginHref}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
                  >
                    <Github className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Continue with GitHub</span>
                  </a>
                ) : null}
              </section>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
