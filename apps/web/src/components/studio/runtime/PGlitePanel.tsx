"use client";

import { useEffect, useRef, useState } from "react";
import type { PGlite, Results } from "@electric-sql/pglite";
import {
  AlertCircle,
  Database,
  FileCode2,
  Gauge,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Table2,
} from "lucide-react";

export interface PGlitePanelProps {
  exerciseId: string;
}

interface TableInspectionEntry {
  tableName: string;
  rowCount: number;
  indexes: Array<{ indexName: string; indexDef: string }>;
}

const SAMPLE_LEDGER_SQL = `-- PostgreSQL Normalized Expense Ledger Sandbox
CREATE TABLE IF NOT EXISTS accounts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  currency CHAR(3) NOT NULL CHECK (char_length(currency) = 3)
);

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS entries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES accounts(id),
  category_id BIGINT NOT NULL REFERENCES categories(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('debit', 'credit')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  occurred_at DATE NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_entries_account_date
  ON entries (account_id, occurred_at DESC);

INSERT INTO accounts (name, currency)
VALUES ('Operating', 'USD'), ('Payroll', 'USD')
ON CONFLICT (name) DO NOTHING;

INSERT INTO categories (name)
VALUES ('Infrastructure'), ('Payroll'), ('Revenue')
ON CONFLICT (name) DO NOTHING;

INSERT INTO entries (account_id, category_id, entry_type, amount_cents, occurred_at, note)
SELECT a.id, c.id, v.entry_type, v.amount_cents, v.occurred_at::date, v.note
FROM (
  VALUES
    ('Operating', 'Revenue', 'credit', 250000, '2026-03-01', 'Customer invoice #1042'),
    ('Operating', 'Infrastructure', 'debit', 18400, '2026-03-02', 'Cloud compute cluster'),
    ('Operating', 'Infrastructure', 'debit', 1299, '2026-03-03', 'Domain renewal')
) AS v(acc_name, cat_name, entry_type, amount_cents, occurred_at, note)
JOIN accounts a ON a.name = v.acc_name
JOIN categories c ON c.name = v.cat_name
WHERE NOT EXISTS (SELECT 1 FROM entries);

SELECT
  a.name AS account,
  c.name AS category,
  e.entry_type,
  e.amount_cents,
  e.occurred_at,
  e.note
FROM entries e
JOIN accounts a ON a.id = e.account_id
JOIN categories c ON c.id = e.category_id
ORDER BY e.occurred_at DESC, e.id DESC;`;

const EXPLAIN_TEMPLATE_SQL = `EXPLAIN (ANALYZE, BUFFERS)
SELECT
  a.name AS account,
  SUM(CASE WHEN e.entry_type = 'credit' THEN e.amount_cents ELSE -e.amount_cents END) AS net_cents
FROM entries e
JOIN accounts a ON a.id = e.account_id
GROUP BY a.name;`;

async function loadSameOriginPGliteAssets(): Promise<{
  pgliteWasmModule: WebAssembly.Module;
  fsBundle: Blob;
}> {
  const [wasmRes, dataRes] = await Promise.all([
    fetch("/wasm/pglite/pglite.wasm"),
    fetch("/wasm/pglite/pglite.data"),
  ]);

  if (!wasmRes.ok) {
    throw new Error(
      `Failed to fetch /wasm/pglite/pglite.wasm (HTTP ${wasmRes.status})`
    );
  }
  if (!dataRes.ok) {
    throw new Error(
      `Failed to fetch /wasm/pglite/pglite.data (HTTP ${dataRes.status})`
    );
  }

  let pgliteWasmModule: WebAssembly.Module;
  try {
    pgliteWasmModule = await WebAssembly.compileStreaming(wasmRes.clone());
  } catch {
    const wasmBytes = await wasmRes.arrayBuffer();
    pgliteWasmModule = await WebAssembly.compile(wasmBytes);
  }

  const fsBundle = await dataRes.blob();
  return { pgliteWasmModule, fsBundle };
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function quoteIdent(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function extractExplainTarget(sqlText: string): string | null {
  const statements = sqlText
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (let i = statements.length - 1; i >= 0; i--) {
    const stmt = statements[i]!;
    if (/^(select|with)\b/i.test(stmt)) {
      return `EXPLAIN (ANALYZE, BUFFERS)\n${stmt};`;
    }
  }
  return null;
}

export function PGlitePanel({ exerciseId }: PGlitePanelProps) {
  const pgRef = useRef<PGlite | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [sqlInput, setSqlInput] = useState(SAMPLE_LEDGER_SQL);
  const [results, setResults] = useState<Array<Results<Record<string, unknown>>>>([]);
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tables, setTables] = useState<TableInspectionEntry[]>([]);
  const [inspecting, setInspecting] = useState(false);

  useEffect(() => {
    return () => {
      const instance = pgRef.current;
      pgRef.current = null;
      if (instance && !instance.closed) {
        void instance.close();
      }
    };
  }, [exerciseId]);

  async function refreshInspector(pg: PGlite): Promise<void> {
    setInspecting(true);
    try {
      const tableQuery = await pg.exec(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name;`
      );
      const indexQuery = await pg.exec(
        `SELECT tablename, indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = 'public'
         ORDER BY tablename, indexname;`
      );

      const tableRows = (tableQuery[0]?.rows ?? []) as Array<{
        table_name: string;
      }>;
      const indexRows = (indexQuery[0]?.rows ?? []) as Array<{
        tablename: string;
        indexname: string;
        indexdef: string;
      }>;

      const entries: TableInspectionEntry[] = [];
      for (const row of tableRows) {
        const tableName = String(row.table_name);
        let rowCount = 0;
        try {
          const countRes = await pg.exec(
            `SELECT COUNT(*)::int AS row_count FROM ${quoteIdent(tableName)};`
          );
          const rawCount = countRes[0]?.rows[0]?.row_count;
          rowCount = typeof rawCount === "number" ? rawCount : Number(rawCount ?? 0);
        } catch {
          rowCount = 0;
        }
        entries.push({
          tableName,
          rowCount,
          indexes: indexRows
            .filter((idx) => idx.tablename === tableName)
            .map((idx) => ({
              indexName: String(idx.indexname),
              indexDef: String(idx.indexdef),
            })),
        });
      }
      setTables(entries);
    } catch {
      // ignore inspector errors if database is mid-reset
    } finally {
      setInspecting(false);
    }
  }

  async function ensureInitialized(): Promise<PGlite> {
    if (pgRef.current && !pgRef.current.closed) {
      return pgRef.current;
    }

    setInitializing(true);
    setErrorMsg(null);

    try {
      const [{ PGlite: PGliteClass }, { pgliteWasmModule, fsBundle }] =
        await Promise.all([
          import("@electric-sql/pglite"),
          loadSameOriginPGliteAssets(),
        ]);

      const instance = await PGliteClass.create({
        pgliteWasmModule,
        fsBundle,
      });

      pgRef.current = instance;
      setReady(true);
      await refreshInspector(instance);
      return instance;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to initialize PGlite PostgreSQL WASM engine.";
      setErrorMsg(message);
      throw err;
    } finally {
      setInitializing(false);
    }
  }

  async function executeSql(sqlText: string): Promise<void> {
    const trimmed = sqlText.trim();
    if (!trimmed || running || initializing) return;

    setRunning(true);
    setErrorMsg(null);
    const startedAt = performance.now();

    try {
      const pg = await ensureInitialized();
      const execResults = await pg.exec(trimmed);
      setResults(execResults as Array<Results<Record<string, unknown>>>);
      setLastDurationMs(Math.round(performance.now() - startedAt));
      await refreshInspector(pg);
    } catch (err) {
      setLastDurationMs(Math.round(performance.now() - startedAt));
      setErrorMsg(
        err instanceof Error ? err.message : "SQL execution failed."
      );
    } finally {
      setRunning(false);
    }
  }

  async function handleResetDb(): Promise<void> {
    if (initializing || running) return;
    const prev = pgRef.current;
    pgRef.current = null;
    setReady(false);
    setResults([]);
    setTables([]);
    setErrorMsg(null);
    if (prev && !prev.closed) {
      await prev.close();
    }
    try {
      await ensureInitialized();
    } catch {
      // errorMsg already set
    }
  }

  function handleLoadSampleSchema(): void {
    setSqlInput(SAMPLE_LEDGER_SQL);
    setErrorMsg(null);
  }

  function handleExplainAnalyze(): void {
    const derived = extractExplainTarget(sqlInput) ?? EXPLAIN_TEMPLATE_SQL;
    setSqlInput(derived);
    void executeSql(derived);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {!ready ? (
            <button
              type="button"
              onClick={() => void ensureInitialized().catch(() => undefined)}
              disabled={initializing}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:border-border-strong disabled:opacity-50"
            >
              {initializing ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Database className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              )}
              <span>
                {initializing ? "Initializing..." : "Initialize PostgreSQL"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleResetDb()}
              disabled={initializing || running}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-subtle px-2.5 py-1.5 text-xs text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Reset DB</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLoadSampleSchema}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Load Sample Schema</span>
          </button>

          <button
            type="button"
            onClick={handleExplainAnalyze}
            disabled={initializing || running}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-50"
          >
            <Gauge className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>EXPLAIN ANALYZE</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void executeSql(sqlInput)}
          disabled={initializing || running || sqlInput.trim().length === 0}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running || initializing ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{running ? "Running SQL..." : "Run SQL"}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
            <label htmlFor={`pglite-sql-${exerciseId}`} className="font-mono">
              PostgreSQL WASM Console (pg.exec multi-statement)
            </label>
            <span className="font-mono tabular-nums">
              {ready ? "Engine: Ready" : "Engine: Standby (lazy-loaded)"}
              {lastDurationMs !== null ? ` · ${lastDurationMs} ms` : ""}
            </span>
          </div>

          <textarea
            id={`pglite-sql-${exerciseId}`}
            value={sqlInput}
            onChange={(e) => setSqlInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void executeSql(sqlInput);
              }
            }}
            spellCheck={false}
            rows={9}
            className="w-full resize-y rounded-[6px] border border-hairline bg-canvas p-2.5 font-mono text-xs leading-relaxed text-ink focus:border-accent focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[8px] border border-fail/40 bg-fail/10 p-3 text-xs text-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-fail" aria-hidden="true" />
            <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[11px] text-ink">
              {errorMsg}
            </pre>
          </div>
        )}

        {results.length > 0 && (
          <div className="space-y-2.5">
            {results.map((res, idx) => {
              const fields = res.fields ?? [];
              const rows = res.rows ?? [];
              return (
                <div
                  key={`${idx}-${res.command ?? "stmt"}`}
                  className="overflow-hidden rounded-[8px] border border-hairline bg-surface"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-3 py-1.5 font-mono text-[11px] text-ink-secondary">
                    <span>
                      Statement #{idx + 1}
                      {res.command ? ` · ${res.command}` : ""}
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {fields.length > 0
                        ? `${rows.length} rows`
                        : `${res.affectedRows ?? res.rowCount ?? 0} affected`}
                    </span>
                  </div>

                  {fields.length > 0 && (
                    <div className="max-h-60 overflow-auto">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead className="sticky top-0 bg-canvas text-ink-secondary">
                          <tr>
                            {fields.map((field) => (
                              <th
                                key={field.name}
                                className="border-b border-hairline px-2.5 py-1.5 font-semibold"
                              >
                                {field.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={fields.length}
                                className="px-2.5 py-2 text-ink-muted"
                              >
                                (0 rows)
                              </td>
                            </tr>
                          ) : (
                            rows.map((row, rowIdx) => (
                              <tr
                                key={rowIdx}
                                className="border-b border-hairline/60 last:border-b-0 hover:bg-subtle/60"
                              >
                                {fields.map((field) => (
                                  <td
                                    key={field.name}
                                    className="px-2.5 py-1.5 tabular-nums text-ink"
                                  >
                                    {formatCellValue(row[field.name])}
                                  </td>
                                ))}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="rounded-[8px] border border-hairline bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <Table2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>Table &amp; Index Inspector</span>
            </div>
            {ready && (
              <button
                type="button"
                onClick={() => {
                  const pg = pgRef.current;
                  if (pg && !pg.closed) void refreshInspector(pg);
                }}
                disabled={inspecting}
                className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 shrink-0 ${inspecting ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            )}
          </div>

          <div className="p-3 text-xs">
            {!ready ? (
              <p className="text-ink-muted">
                Initialize PostgreSQL or run a SQL script to inspect{" "}
                <code className="font-mono text-ink">public</code> schema tables
                and <code className="font-mono text-ink">pg_indexes</code>.
              </p>
            ) : tables.length === 0 ? (
              <p className="text-ink-muted">
                No tables in <code className="font-mono text-ink">public</code>{" "}
                schema yet. Click <span className="font-mono text-ink">Run SQL</span>{" "}
                to execute the sample ledger schema.
              </p>
            ) : (
              <ul className="space-y-2">
                {tables.map((table) => (
                  <li
                    key={table.tableName}
                    className="rounded-[6px] border border-hairline bg-canvas p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const previewSql = `SELECT * FROM ${quoteIdent(table.tableName)} LIMIT 25;`;
                          setSqlInput(previewSql);
                          void executeSql(previewSql);
                        }}
                        className="font-mono text-xs font-semibold text-accent hover:underline"
                      >
                        {table.tableName}
                      </button>
                      <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                        {table.rowCount} rows
                      </span>
                    </div>

                    {table.indexes.length > 0 && (
                      <ul className="mt-2 space-y-1 border-t border-hairline/70 pt-2 font-mono text-[11px] text-ink-muted">
                        {table.indexes.map((idx) => (
                          <li key={idx.indexName} className="break-all">
                            <span className="text-ink-secondary">
                              {idx.indexName}:
                            </span>{" "}
                            {idx.indexDef}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
