"use client";

import type { FileSystemTree, WebContainer } from "@webcontainer/api";
import type * as tsTypes from "typescript";

export interface WebContainerFileInput {
  path: string;
  content: string;
}

export interface WebContainerRunOptions {
  starterFiles: WebContainerFileInput[];
  testFiles: WebContainerFileInput[];
  bootTimeoutMs?: number;
  executionTimeoutMs?: number;
}

export type WebContainerFallbackReason =
  | "browser_unavailable"
  | "cross_origin_isolation_unavailable"
  | "boot_timeout"
  | "boot_error"
  | "execution_timeout";

export interface WebContainerRunResult {
  status: "passed" | "failed" | "fallback" | "error";
  exitCode: number;
  passedCount: number;
  failedCount: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  fallbackReason?: WebContainerFallbackReason;
  errorMessage?: string;
}

const DEFAULT_BOOT_TIMEOUT_MS = 15_000;
const DEFAULT_EXECUTION_TIMEOUT_MS = 30_000;

let webContainerBootPromise: Promise<WebContainer> | null = null;
let runQueue: Promise<void> = Promise.resolve();

function stripAnsi(input: string): string {
  return input.replace(
    /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/g,
    ""
  );
}

function rewriteRelativeTsSpecifier(specifier: string): string {
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    (specifier.endsWith(".ts") || specifier.endsWith(".tsx"))
  ) {
    return specifier.replace(/\.tsx?$/, ".mjs");
  }
  return specifier;
}

function createRewriteTransformer(
  ts: typeof tsTypes
): tsTypes.TransformerFactory<tsTypes.SourceFile> {
  return (context) => {
    const visit: tsTypes.Visitor = (node) => {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const nextSpec = rewriteRelativeTsSpecifier(node.moduleSpecifier.text);
        if (nextSpec !== node.moduleSpecifier.text) {
          return ts.factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            ts.factory.createStringLiteral(nextSpec),
            node.attributes
          );
        }
      }

      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const nextSpec = rewriteRelativeTsSpecifier(node.moduleSpecifier.text);
        if (nextSpec !== node.moduleSpecifier.text) {
          return ts.factory.updateExportDeclaration(
            node,
            node.modifiers,
            node.isTypeOnly,
            node.exportClause,
            ts.factory.createStringLiteral(nextSpec),
            node.attributes
          );
        }
      }

      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length >= 1
      ) {
        const firstArg = node.arguments[0];
        if (firstArg && ts.isStringLiteral(firstArg)) {
          const nextSpec = rewriteRelativeTsSpecifier(firstArg.text);
          if (nextSpec !== firstArg.text) {
            return ts.factory.updateCallExpression(
              node,
              node.expression,
              node.typeArguments,
              [
                ts.factory.createStringLiteral(nextSpec),
                ...node.arguments.slice(1),
              ]
            );
          }
        }
      }

      return ts.visitEachChild(node, visit, context);
    };

    return (sourceFile) => ts.visitNode(sourceFile, visit) as tsTypes.SourceFile;
  };
}

function transpileTypeScriptFile(
  ts: typeof tsTypes,
  filePath: string,
  source: string
): { outPath: string; code: string } {
  const isTs = filePath.endsWith(".ts") || filePath.endsWith(".tsx");
  if (!isTs) {
    return { outPath: filePath, code: source };
  }

  const result = ts.transpileModule(source, {
    fileName: filePath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      isolatedModules: true,
      sourceMap: false,
    },
    transformers: {
      before: [createRewriteTransformer(ts)],
    },
  });

  return {
    outPath: filePath.replace(/\.tsx?$/, ".mjs"),
    code: result.outputText,
  };
}

function insertIntoTree(
  root: FileSystemTree,
  relPath: string,
  contents: string
): void {
  const parts = relPath
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..");

  if (parts.length === 0) return;

  let cursor = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const dirName = parts[i]!;
    const existing = cursor[dirName];
    if (existing && "directory" in existing) {
      cursor = existing.directory;
    } else {
      const nextDir: FileSystemTree = {};
      cursor[dirName] = { directory: nextDir };
      cursor = nextDir;
    }
  }

  const fileName = parts[parts.length - 1]!;
  cursor[fileName] = { file: { contents } };
}

function parseNodeTestCounts(output: string): {
  passedCount: number;
  failedCount: number;
} {
  const passMatch = output.match(/(?:ℹ|#)\s*pass\s+(\d+)/i);
  const failMatch = output.match(/(?:ℹ|#)\s*fail\s+(\d+)/i);
  if (passMatch || failMatch) {
    return {
      passedCount: passMatch ? Number.parseInt(passMatch[1] ?? "0", 10) : 0,
      failedCount: failMatch ? Number.parseInt(failMatch[1] ?? "0", 10) : 0,
    };
  }

  const lines = output.split(/\r?\n/);
  let passedCount = 0;
  let failedCount = 0;
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (/^(?:ok \d+ -|✔)/.test(trimmed)) {
      passedCount += 1;
    } else if (/^(?:not ok \d+ -|✖)/.test(trimmed)) {
      failedCount += 1;
    }
  }
  return { passedCount, failedCount };
}

class TimeoutSignalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutSignalError";
  }
}

async function getWebContainerSingleton(
  bootTimeoutMs: number
): Promise<WebContainer> {
  const { WebContainer: WebContainerApi } = await import("@webcontainer/api");

  if (!webContainerBootPromise) {
    webContainerBootPromise = WebContainerApi.boot().catch((err) => {
      webContainerBootPromise = null;
      throw err;
    });
  }

  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = window.setTimeout(() => {
      reject(
        new TimeoutSignalError(
          `WebContainer boot exceeded ${Math.round(bootTimeoutMs / 1000)}s timeout.`
        )
      );
    }, bootTimeoutMs);
  });

  try {
    return await Promise.race([webContainerBootPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }
}

async function executeSingleRun(
  options: WebContainerRunOptions
): Promise<WebContainerRunResult> {
  const startedAt = performance.now();

  if (typeof window === "undefined") {
    return {
      status: "fallback",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      stdout: "",
      stderr: "",
      durationMs: 0,
      fallbackReason: "browser_unavailable",
      errorMessage: "WebContainers require a browser environment.",
    };
  }

  if (window.crossOriginIsolated !== true) {
    return {
      status: "fallback",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      stdout: "",
      stderr: "",
      durationMs: Math.round(performance.now() - startedAt),
      fallbackReason: "cross_origin_isolation_unavailable",
      errorMessage:
        "Cross-Origin Isolation (COOP/COEP) is not active in this browser context. Run the verification command locally instead.",
    };
  }

  const bootTimeoutMs = options.bootTimeoutMs ?? DEFAULT_BOOT_TIMEOUT_MS;
  const executionTimeoutMs =
    options.executionTimeoutMs ?? DEFAULT_EXECUTION_TIMEOUT_MS;

  let wc: WebContainer;
  try {
    wc = await getWebContainerSingleton(bootTimeoutMs);
  } catch (err) {
    const isTimeout = err instanceof TimeoutSignalError;
    return {
      status: "fallback",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      stdout: "",
      stderr: "",
      durationMs: Math.round(performance.now() - startedAt),
      fallbackReason: isTimeout ? "boot_timeout" : "boot_error",
      errorMessage:
        err instanceof Error
          ? err.message
          : "WebContainer failed to boot in this browser session.",
    };
  }

  try {
    const tsImport = await import("typescript");
    const ts = ((tsImport as unknown as { default?: typeof tsTypes }).default ??
      tsImport) as typeof tsTypes;

    await wc.fs.rm("starter", { recursive: true, force: true });
    await wc.fs.rm("tests", { recursive: true, force: true });

    const tree: FileSystemTree = {};
    insertIntoTree(
      tree,
      "package.json",
      JSON.stringify(
        {
          name: "shipmap-exercise",
          version: "0.0.0",
          private: true,
          type: "module",
        },
        null,
        2
      )
    );

    for (const file of options.starterFiles) {
      const { outPath, code } = transpileTypeScriptFile(
        ts,
        file.path,
        file.content
      );
      insertIntoTree(tree, outPath, code);
    }

    const testEntrypoints: string[] = [];
    for (const file of options.testFiles) {
      const { outPath, code } = transpileTypeScriptFile(
        ts,
        file.path,
        file.content
      );
      insertIntoTree(tree, outPath, code);
      if (outPath.endsWith(".mjs") || outPath.endsWith(".js")) {
        testEntrypoints.push(outPath);
      }
    }

    await wc.mount(tree);

    const proc = await wc.spawn("node", ["--test", ...testEntrypoints]);
    const outputChunks: string[] = [];

    const reader = proc.output.getReader();
    const readOutput = (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            outputChunks.push(value);
          }
        }
      } catch {
        // stream closed on kill or exit
      }
    })();

    let execTimerId: number | undefined;
    let timedOut = false;

    const exitCode = await Promise.race([
      proc.exit,
      new Promise<number>((resolve) => {
        execTimerId = window.setTimeout(() => {
          timedOut = true;
          try {
            proc.kill();
          } catch {
            // ignore kill error
          }
          resolve(124);
        }, executionTimeoutMs);
      }),
    ]);

    if (execTimerId !== undefined) {
      window.clearTimeout(execTimerId);
    }

    await Promise.race([
      readOutput,
      new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
    ]);

    const cleanOutput = stripAnsi(outputChunks.join(""));
    const counts = parseNodeTestCounts(cleanOutput);
    const durationMs = Math.round(performance.now() - startedAt);

    if (timedOut) {
      return {
        status: "fallback",
        exitCode,
        passedCount: counts.passedCount,
        failedCount: counts.failedCount,
        stdout: cleanOutput,
        stderr: "",
        durationMs,
        fallbackReason: "execution_timeout",
        errorMessage: `Node/TS test execution timed out after ${Math.round(executionTimeoutMs / 1000)}s.`,
      };
    }

    return {
      status: exitCode === 0 ? "passed" : "failed",
      exitCode,
      passedCount: counts.passedCount,
      failedCount: counts.failedCount,
      stdout: cleanOutput,
      stderr: "",
      durationMs,
    };
  } catch (err) {
    return {
      status: "fallback",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      stdout: "",
      stderr: "",
      durationMs: Math.round(performance.now() - startedAt),
      fallbackReason: "boot_error",
      errorMessage:
        err instanceof Error
          ? err.message
          : "WebContainer test execution encountered an unexpected error.",
    };
  }
}

export function runWebContainerTests(
  options: WebContainerRunOptions
): Promise<WebContainerRunResult> {
  const next = runQueue.then(() => executeSingleRun(options));
  runQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}
