"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Play,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  runPyodideTests,
  type PyodideRunResult,
} from "@/lib/runtimes/pyodide-runner";
import { getRuntimeState, saveRuntimeState } from "@/lib/studio-db";
import type {
  ExerciseStudioBundle,
  RuntimeStatusSnapshot,
} from "@/lib/studio-types";

export interface PyodidePanelProps {
  bundle: ExerciseStudioBundle;
  workspaceFiles: Record<string, string>;
  onStatusChange?: (snapshot: RuntimeStatusSnapshot) => void;
  onSwitchToLocalCli?: () => void;
}

export function PyodidePanel({
  bundle,
  workspaceFiles,
  onStatusChange,
  onSwitchToLocalCli,
}: PyodidePanelProps) {
  const exerciseId = `${bundle.project.id}/${bundle.exercise.slug}`;
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PyodideRunResult | null>(null);
  const [showRawOutput, setShowRawOutput] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const starterStudioFiles = bundle.files.filter((f) => f.role === "starter");
  const testStudioFiles = bundle.files.filter((f) => f.role === "test");
  const packages = bundle.runtime.requiredPythonPackages;
  const limitationNote = bundle.runtime.pyodideLimitationNote;
  const canRunPyodide = bundle.runtime.supportsPyodide;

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

  async function handleRunPytest() {
    if (running || !canRunPyodide) return;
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

    const runResult = await runPyodideTests({
      starterFiles: starterPayload,
      testFiles: testPayload,
      packages,
    });

    setResult(runResult);
    setRunning(false);
    if (runResult.status === "error") {
      setShowRawOutput(true);
    }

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
          {packages.map((pkg) => (
            <span
              key={pkg}
              className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
            >
              {pkg}
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleRunPytest()}
          disabled={running || !canRunPyodide}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{running ? "Running pytest..." : "Run pytest"}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {limitationNote && (
          <div
            role="note"
            className="space-y-2 rounded-[8px] border border-warn/40 bg-warn/10 p-3 text-xs text-ink"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warn"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-ink">
                  Browser WASM Runtime Limitation
                </p>
                <p className="leading-relaxed text-ink-secondary">
                  {limitationNote}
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

        {!result && !running && canRunPyodide && (
          <div className="rounded-[8px] border border-hairline bg-surface p-4 text-xs text-ink-secondary">
            <p className="font-medium text-ink">
              Pyodide WASM runner is ready on demand.
            </p>
            <p className="mt-1 leading-relaxed">
              Click <span className="font-mono text-ink">Run pytest</span> to
              boot Python in an isolated Web Worker, write your current editor
              files into <span className="font-mono text-ink">/workspace</span>,
              and execute{" "}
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
              Executing pytest in isolated Pyodide worker (first run downloads
              Python &amp; packages)...
            </span>
          </div>
        )}

        {result && result.status === "error" && (
          <div
            role="alert"
            className="space-y-2 rounded-[8px] border border-fail/40 bg-fail/10 p-3 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-fail"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-ink">
                  Pyodide execution did not complete cleanly
                </p>
                <p className="break-words text-ink-secondary">
                  {result.errorMessage ||
                    "Pyodide failed to initialize or encountered a collection error."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-surface px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">
                {bundle.exercise.verification_spec.command}
              </code>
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
                <span>{copiedCmd ? "Copied" : "Copy CLI command"}</span>
              </button>
            </div>
          </div>
        )}

        {result && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-hairline bg-surface px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {result.status === "passed" ? (
                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-pass/10 px-2 py-0.5 font-mono text-[11px] font-medium text-pass">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Passed</span>
                  </span>
                ) : result.status === "failed" ? (
                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-fail/40 bg-fail/10 px-2 py-0.5 font-mono text-[11px] font-medium text-fail">
                    <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Failed</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-warn/40 bg-warn/10 px-2 py-0.5 font-mono text-[11px] font-medium text-warn">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Error</span>
                  </span>
                )}

                <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                  {result.passedCount} passed · {result.failedCount} failed
                  {result.errorCount > 0 ? ` · ${result.errorCount} errors` : ""}
                  {result.skippedCount > 0
                    ? ` · ${result.skippedCount} skipped`
                    : ""}
                </span>
              </div>

              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {result.durationMs} ms
              </span>
            </div>

            {result.tests.length > 0 && (
              <ul className="space-y-2">
                {result.tests.map((testCase) => (
                  <li
                    key={testCase.nodeid}
                    className="rounded-[6px] border border-hairline bg-surface p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {testCase.outcome === "passed" ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-pass"
                            aria-hidden="true"
                          />
                        ) : testCase.outcome === "failed" ? (
                          <XCircle
                            className="h-3.5 w-3.5 shrink-0 text-fail"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertCircle
                            className="h-3.5 w-3.5 shrink-0 text-warn"
                            aria-hidden="true"
                          />
                        )}
                        <span className="break-all font-mono text-[11px] text-ink">
                          {testCase.nodeid}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                        {testCase.durationMs} ms
                      </span>
                    </div>

                    {testCase.message && (
                      <pre className="mt-2 max-h-56 overflow-auto rounded-[4px] border border-hairline bg-canvas p-2 font-mono text-[11px] leading-relaxed text-ink-secondary">
                        {testCase.message}
                      </pre>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="rounded-[8px] border border-hairline bg-surface">
              <button
                type="button"
                onClick={() => setShowRawOutput((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] font-medium text-ink-secondary hover:text-ink"
              >
                <span className="inline-flex items-center gap-1.5">
                  {showRawOutput ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>Raw pytest output (stdout / stderr)</span>
                </span>
                <span className="tabular-nums text-ink-muted">
                  exit {result.exitCode}
                </span>
              </button>

              {showRawOutput && (
                <pre className="max-h-64 overflow-auto border-t border-hairline bg-canvas p-3 font-mono text-[11px] leading-relaxed text-ink-secondary">
                  {[result.stdout, result.stderr].filter(Boolean).join("\n") ||
                    "(no output captured)"}
                </pre>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
