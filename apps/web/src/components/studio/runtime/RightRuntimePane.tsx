"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Circle,
  Cpu,
  Database,
  Loader2,
  Terminal,
  XCircle,
} from "lucide-react";
import { getRuntimeState, useLiveQuery } from "@/lib/studio-db";
import type {
  ExerciseStudioBundle,
  RuntimeStatus,
  RuntimeStatusSnapshot,
} from "@/lib/studio-types";
import { LocalCliPanel } from "./LocalCliPanel";
import { PGlitePanel } from "./PGlitePanel";
import { PyodidePanel } from "./PyodidePanel";
import { WebContainerPanel } from "./WebContainerPanel";

export interface RightRuntimePaneProps {
  bundle: ExerciseStudioBundle;
  workspaceFiles: Record<string, string>;
  onStatusChange?: (snapshot: RuntimeStatusSnapshot) => void;
}

type RuntimeTabId = "pyodide" | "pglite" | "webcontainer" | "local_cli";

interface RuntimeTabDef {
  id: RuntimeTabId;
  label: string;
}

function getDefaultTab(bundle: ExerciseStudioBundle, tabs: RuntimeTabDef[]): RuntimeTabId {
  const primary = bundle.runtime.primary;
  if (tabs.some((t) => t.id === primary)) {
    return primary;
  }
  return tabs[0]?.id ?? "local_cli";
}

function renderStatusBadge(snapshot: RuntimeStatusSnapshot) {
  const status: RuntimeStatus = snapshot.status;
  switch (status) {
    case "running":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
          <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
          <span>Running</span>
        </span>
      );
    case "passed":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Passed</span>
          {snapshot.durationMs !== undefined && (
            <span className="tabular-nums opacity-80">
              {snapshot.durationMs}ms
            </span>
          )}
        </span>
      );
    case "self_verified":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Self-Verified</span>
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-fail/40 bg-fail/10 px-2 py-0.5 font-mono text-[11px] font-medium text-fail">
          <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Failed</span>
          {snapshot.durationMs !== undefined && (
            <span className="tabular-nums opacity-80">
              {snapshot.durationMs}ms
            </span>
          )}
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-warn/40 bg-warn/10 px-2 py-0.5 font-mono text-[11px] font-medium text-warn">
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Error</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-muted">
          <Circle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          <span>Idle</span>
        </span>
      );
  }
}

export function RightRuntimePane({
  bundle,
  workspaceFiles,
  onStatusChange,
}: RightRuntimePaneProps) {
  const exerciseId = `${bundle.project.id}/${bundle.exercise.slug}`;

  const tabs = useMemo<RuntimeTabDef[]>(() => {
    const list: RuntimeTabDef[] = [];
    if (
      bundle.runtime.supportsPyodide ||
      Boolean(bundle.runtime.pyodideLimitationNote)
    ) {
      list.push({ id: "pyodide", label: "Pyodide (pytest)" });
    }
    if (bundle.runtime.supportsPGlite) {
      list.push({ id: "pglite", label: "PostgreSQL (PGlite)" });
    }
    if (bundle.runtime.supportsWebContainer) {
      list.push({ id: "webcontainer", label: "Node/TS (WebContainers)" });
    }
    if (bundle.runtime.supportsLocalCli) {
      list.push({ id: "local_cli", label: "Local CLI" });
    }
    return list;
  }, [bundle.runtime]);

  const [activeTab, setActiveTab] = useState<RuntimeTabId>(() =>
    getDefaultTab(bundle, tabs)
  );
  const [liveStatus, setLiveStatus] = useState<RuntimeStatusSnapshot>({
    status: "idle",
  });

  const persistedState = useLiveQuery(
    () => getRuntimeState(exerciseId),
    [exerciseId],
    undefined
  );

  useEffect(() => {
    setActiveTab(getDefaultTab(bundle, tabs));
    setLiveStatus({ status: "idle" });
  }, [exerciseId, bundle, tabs]);

  useEffect(() => {
    if (!persistedState) return;
    setLiveStatus((current) => {
      if (current.status === "running") {
        return current;
      }
      return {
        status: persistedState.lastStatus,
        durationMs: persistedState.lastDurationMs,
      };
    });
  }, [persistedState]);

  function handleStatusChange(snapshot: RuntimeStatusSnapshot) {
    setLiveStatus(snapshot);
    onStatusChange?.(snapshot);
  }

  function getTabIcon(tabId: RuntimeTabId) {
    switch (tabId) {
      case "pyodide":
        return <Cpu className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case "pglite":
        return <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case "webcontainer":
        return <Box className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case "local_cli":
        return <Terminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    }
  }

  const hasLocalCliTab = tabs.some((t) => t.id === "local_cli");

  return (
    <section
      aria-label="Verification Runtime Pane"
      className="flex h-full min-h-0 flex-col bg-canvas"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2">
        <div
          role="tablist"
          aria-label="Runtime environments"
          className="flex flex-wrap items-center gap-1"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={
                  selected
                    ? "inline-flex items-center gap-1.5 rounded-[6px] border border-accent/50 bg-accent-subtle px-2.5 py-1 text-xs font-medium text-accent"
                    : "inline-flex items-center gap-1.5 rounded-[6px] border border-transparent px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-hairline hover:bg-subtle hover:text-ink"
                }
              >
                {getTabIcon(tab.id)}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center">{renderStatusBadge(liveStatus)}</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {(bundle.runtime.supportsPyodide ||
          Boolean(bundle.runtime.pyodideLimitationNote)) && (
          <div
            role="tabpanel"
            hidden={activeTab !== "pyodide"}
            className={
              activeTab === "pyodide"
                ? "flex min-h-0 flex-1 flex-col"
                : "hidden"
            }
          >
            <PyodidePanel
              bundle={bundle}
              workspaceFiles={workspaceFiles}
              onStatusChange={handleStatusChange}
              onSwitchToLocalCli={
                hasLocalCliTab ? () => setActiveTab("local_cli") : undefined
              }
            />
          </div>
        )}

        {bundle.runtime.supportsPGlite && (
          <div
            role="tabpanel"
            hidden={activeTab !== "pglite"}
            className={
              activeTab === "pglite"
                ? "flex min-h-0 flex-1 flex-col"
                : "hidden"
            }
          >
            <PGlitePanel exerciseId={exerciseId} />
          </div>
        )}

        {bundle.runtime.supportsWebContainer && (
          <div
            role="tabpanel"
            hidden={activeTab !== "webcontainer"}
            className={
              activeTab === "webcontainer"
                ? "flex min-h-0 flex-1 flex-col"
                : "hidden"
            }
          >
            <WebContainerPanel
              bundle={bundle}
              workspaceFiles={workspaceFiles}
              onStatusChange={handleStatusChange}
              onSwitchToLocalCli={
                hasLocalCliTab ? () => setActiveTab("local_cli") : undefined
              }
            />
          </div>
        )}

        {bundle.runtime.supportsLocalCli && (
          <div
            role="tabpanel"
            hidden={activeTab !== "local_cli"}
            className={
              activeTab === "local_cli"
                ? "flex min-h-0 flex-1 flex-col"
                : "hidden"
            }
          >
            <LocalCliPanel
              bundle={bundle}
              onStatusChange={handleStatusChange}
            />
          </div>
        )}
      </div>
    </section>
  );
}
