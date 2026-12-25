"use client";

import type {
  PyodideTestCaseResult,
  PyodideWorkerFileInput,
  PyodideWorkerRunRequest,
  PyodideWorkerRunResponse,
} from "./pyodide.worker";

export type { PyodideTestCaseResult, PyodideWorkerFileInput };

export interface PyodideRunOptions {
  starterFiles: PyodideWorkerFileInput[];
  testFiles: PyodideWorkerFileInput[];
  packages: string[];
  timeoutMs?: number;
}

export interface PyodideRunResult {
  status: "passed" | "failed" | "error";
  exitCode: number;
  passedCount: number;
  failedCount: number;
  errorCount: number;
  skippedCount: number;
  tests: PyodideTestCaseResult[];
  stdout: string;
  stderr: string;
  durationMs: number;
  errorMessage?: string;
}

const DEFAULT_PYODIDE_INDEX_URL =
  "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
const DEFAULT_RUN_TIMEOUT_MS = 90_000;

let activeWorker: Worker | null = null;
let runQueue: Promise<void> = Promise.resolve();
let runCounter = 0;

function getPyodideIndexUrl(): string {
  const configured = process.env.NEXT_PUBLIC_PYODIDE_INDEX_URL;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  return DEFAULT_PYODIDE_INDEX_URL;
}

export function terminatePyodideWorker(): void {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
}

function getOrCreateWorker(): Worker {
  if (!activeWorker) {
    activeWorker = new Worker(
      new URL("./pyodide.worker.ts", import.meta.url),
      { type: "module" }
    );
  }
  return activeWorker;
}

function executeSingleRun(options: PyodideRunOptions): Promise<PyodideRunResult> {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return Promise.resolve({
      status: "error",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      errorCount: 1,
      skippedCount: 0,
      tests: [],
      stdout: "",
      stderr: "",
      durationMs: 0,
      errorMessage: "Web Workers are unavailable in this environment.",
    });
  }

  const runId = `py-run-${++runCounter}-${Date.now()}`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS;
  const startedAt = performance.now();

  return new Promise<PyodideRunResult>((resolve) => {
    let settled = false;
    let worker: Worker;

    try {
      worker = getOrCreateWorker();
    } catch (err) {
      resolve({
        status: "error",
        exitCode: 1,
        passedCount: 0,
        failedCount: 0,
        errorCount: 1,
        skippedCount: 0,
        tests: [],
        stdout: "",
        stderr: "",
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage:
          err instanceof Error
            ? err.message
            : "Failed to initialize Pyodide Web Worker.",
      });
      return;
    }

    const cleanup = () => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onMessageError);
      window.clearTimeout(timer);
    };

    const finishWithError = (errorMessage: string, terminate: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (terminate) {
        terminatePyodideWorker();
      }
      resolve({
        status: "error",
        exitCode: 1,
        passedCount: 0,
        failedCount: 0,
        errorCount: 1,
        skippedCount: 0,
        tests: [],
        stdout: "",
        stderr: "",
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage,
      });
    };

    const timer = window.setTimeout(() => {
      finishWithError(
        `Pyodide execution timed out after ${Math.round(timeoutMs / 1000)}s. Verify offline/CDN connectivity or run locally via CLI.`,
        true
      );
    }, timeoutMs);

    const onMessage = (event: MessageEvent<PyodideWorkerRunResponse>) => {
      const payload = event.data;
      if (!payload || payload.type !== "result" || payload.runId !== runId) {
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        status: payload.status,
        exitCode: payload.exitCode,
        passedCount: payload.passedCount,
        failedCount: payload.failedCount,
        errorCount: payload.errorCount,
        skippedCount: payload.skippedCount,
        tests: payload.tests,
        stdout: payload.stdout,
        stderr: payload.stderr,
        durationMs: payload.durationMs,
        errorMessage: payload.errorMessage,
      });
    };

    const onError = (event: ErrorEvent) => {
      finishWithError(
        event.message ||
          "Pyodide worker encountered a network or runtime loading error.",
        true
      );
    };

    const onMessageError = () => {
      finishWithError("Pyodide worker message deserialization failed.", true);
    };

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onMessageError);

    const request: PyodideWorkerRunRequest = {
      type: "run",
      runId,
      indexURL: getPyodideIndexUrl(),
      starterFiles: options.starterFiles,
      testFiles: options.testFiles,
      packages: options.packages,
    };

    try {
      worker.postMessage(request);
    } catch (err) {
      finishWithError(
        err instanceof Error
          ? err.message
          : "Failed to post message to Pyodide worker.",
        true
      );
    }
  });
}

export function runPyodideTests(
  options: PyodideRunOptions
): Promise<PyodideRunResult> {
  const next = runQueue.then(() => executeSingleRun(options));
  runQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}
