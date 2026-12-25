"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  runWebContainerTests,
  type WebContainerRunResult,
} from "@/lib/runtimes/webcontainer-runner";
import { getRuntimeState, saveRuntimeState } from "@/lib/studio-db";
import type {
  ExerciseStudioBundle,
  RuntimeStatusSnapshot,
} from "@/lib/studio-types";

export interface WebContainerPanelProps {
  bundle: ExerciseStudioBundle;
  workspaceFiles: Record<string, string>;
  onStatusChange?: (snapshot: RuntimeStatusSnapshot) => void;
  onSwitchToLocalCli?: () => void;
}

export function WebContainerPanel({
  bundle,
  workspaceFiles,
  onStatusChange,
  onSwitchToLocalCli,
}: WebContainerPanelProps) {
  const exerciseId = `${bundle.project.id}/${bundle.exercise.slug}`;
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<WebContainerRunResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const starterStudioFiles = bundle.files.filter((f) => f.role === "starter");
  const testStudioFiles = bundle.files.filter((f) => f.role === "test");

  async function handleCopyCommand() {
    try {
      await navigator.clipboard.writeText(
        bundle.exercise.verification_spec.command
      );
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  async function handleRunNodeTests() {
    if (running) return;
    setRunning(true);
    onStatusChange?.({ status: "running" });

    const starterPayload = starterStudioFiles.map((file) => ({
      path: file.path,
      content: workspaceFiles[file.path] ?? file.content,
    }));
    const testPayload = testStudioFiles.map((file) => ({
      path: file.path,
      content: file.content,
    }));

    const runResult = await runWebContainerTests({
      starterFiles: starterPayload,
      testFiles: testPayload,
    });

    setResult(runResult);
    setRunning(false);

    const persistedStatus =
      runResult.status === "passed"
        ? "passed"
        : runResult.status === "failed"
          ? "failed"
          : "error";

    onStatusChange?.({
      status: persistedStatus,
      durationMs: runResult.durationMs,
    });

    try {
      const existing = await getRuntimeState(exerciseId);
      await saveRuntimeState({
        exerciseId,
        checkedRubricIndices: existing?.checkedRubricIndices ?? [],
        lastStatus: persistedStatus,
        lastDurationMs: runResult.durationMs,
      });
    } catch {
      // Dexie persistence is best-effort
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
            node --test
          </span>
          <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
            ESM (.mjs)
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleRunNodeTests()}
          disabled={running}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{running ? "Running Node/TS..." : "Run Node/TS Tests"}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!result && !running && (
          <div className="space-y-2 rounded-[8px] border border-hairline bg-surface p-4 text-xs text-ink-secondary">
            <p className="font-medium text-ink">
              WebContainers Node/TypeScript runner is ready on demand.
            </p>
            <p className="leading-relaxed">
              Click{" "}
              <span className="font-mono text-ink">Run Node/TS Tests</span> to
              boot a single-session WebContainer, transpile TypeScript modules
              to ESM, and run{" "}
              <span className="font-mono text-ink">
                {testStudioFiles.map((f) => f.name).join(", ")}
              </span>
              .
            </p>
          </div>
        )}

        {running && (
          <div className="flex items-center gap-2 rounded-[8px] border border-hairline bg-surface p-3 text-xs text-ink-secondary">
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-accent"
              aria-hidden="true"
            />
            <span>
              Booting WebContainer, transpiling TypeScript, and running node
              --test...
            </span>
          </div>
        )}

        {result && (result.status === "fallback" || result.status === "error") && (
          <div
            role="status"
            className="space-y-2.5 rounded-[8px] border border-warn/40 bg-warn/10 p-3 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warn"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-ink">
                  WebContainer unavailable in this browser session
                </p>
                <p className="break-words leading-relaxed text-ink-secondary">
                  {result.errorMessage ||
                    "Use your local Node 22+ toolchain to verify this TypeScript exercise."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-surface px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">
                {bundle.exercise.verification_spec.command}
              </code>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyCommand()}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-subtle px-2 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
                >
                  {copiedCmd ? (
                    <Check className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{copiedCmd ? "Copied" : "Copy"}</span>
                </button>
                {onSwitchToLocalCli && (
                  <button
                    type="button"
                    onClick={onSwitchToLocalCli}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-1 text-[11px] font-medium text-accent hover:border-accent"
                  >
                    <Terminal className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Open Local CLI</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {result && (result.status === "passed" || result.status === "failed") && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-hairline bg-surface px-3 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {result.status === "passed" ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Passed</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-fail/40 bg-fail/10 px-2 py-0.5 font-mono text-[11px] font-medium text-fail">
                  <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Failed</span>
                </span>
              )}

              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                {result.passedCount} passed · {result.failedCount} failed · exit{" "}
                {result.exitCode}
              </span>
            </div>

            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              {result.durationMs} ms
            </span>
          </div>
        )}

        {result && (result.stdout || result.stderr) && (
          <div className="overflow-hidden rounded-[8px] border border-hairline bg-surface">
            <div className="border-b border-hairline bg-subtle px-3 py-1.5 font-mono text-[11px] text-ink-secondary">
              node --test output
            </div>
            <pre className="max-h-80 overflow-auto bg-canvas p-3 font-mono text-[11px] leading-relaxed text-ink-secondary">
              {[result.stdout, result.stderr].filter(Boolean).join("\n")}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
