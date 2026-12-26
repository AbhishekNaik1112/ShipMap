if (typeof window !== "undefined") {
  throw new Error("d1-client.ts is strictly server-only and cannot run in the browser.");
}

export type D1Param = string | number | boolean | null;

export interface D1Statement {
  sql: string;
  params?: readonly D1Param[];
}

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1QueryResult<T = Record<string, unknown>> {
  success: boolean;
  results: T[];
  meta?: D1Meta;
}

export interface D1Adapter {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: readonly D1Param[]
  ): Promise<D1QueryResult<T>>;
  execute(
    sql: string,
    params?: readonly D1Param[]
  ): Promise<D1QueryResult<Record<string, unknown>>>;
  batch(statements: ReadonlyArray<D1Statement>): Promise<D1QueryResult[]>;
  close?: () => void;
}

interface CloudflareD1RawResult<T = Record<string, unknown>> {
  success?: boolean;
  results?: T[];
  meta?: D1Meta;
}

interface CloudflareD1ApiResponse<T = Record<string, unknown>> {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: Array<CloudflareD1RawResult<T>>;
}

const CLOUDFLARE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

let testAdapter: D1Adapter | null = null;
let cachedSqlitePath: string | null = null;
let cachedSqliteAdapterPromise: Promise<D1Adapter> | null = null;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("d1-client.ts is strictly server-only and cannot run in the browser.");
  }
}

function getD1RestConfig(): {
  accountId: string;
  databaseId: string;
  apiToken: string;
} | null {
  const accountId = (
    process.env.CLOUDFLARE_ACCOUNT_ID ??
    process.env.CLOUDFLARE_D1_ACCOUNT_ID ??
    ""
  ).trim();
  const databaseId = (process.env.CLOUDFLARE_D1_DATABASE_ID ?? "").trim();
  const apiToken = (
    process.env.CLOUDFLARE_API_TOKEN ??
    process.env.CLOUDFLARE_D1_API_TOKEN ??
    ""
  ).trim();

  if (!accountId || !databaseId || !apiToken) {
    return null;
  }
  if (!CLOUDFLARE_ID_RE.test(accountId) || !CLOUDFLARE_ID_RE.test(databaseId)) {
    throw new Error("Invalid Cloudflare accountId or databaseId format.");
  }
  return { accountId, databaseId, apiToken };
}

function getSqlitePath(): string | null {
  const raw = (process.env.SHIPMAP_SQLITE_PATH ?? "").trim();
  return raw.length > 0 ? raw : null;
}

export function isD1RestConfigured(): boolean {
  assertServerOnly();
  return getD1RestConfig() !== null;
}

export function isD1Configured(): boolean {
  assertServerOnly();
  return testAdapter !== null || getSqlitePath() !== null || getD1RestConfig() !== null;
}

export function setD1TestAdapter(adapter: D1Adapter | null): void {
  assertServerOnly();
  testAdapter = adapter;
}

function normalizeParams(params?: readonly D1Param[]): D1Param[] {
  if (!params || params.length === 0) {
    return [];
  }
  return params.map((value, idx) => {
    if (value === undefined) {
      throw new Error(`D1 query parameter at index ${idx} is undefined; use null instead.`);
    }
    if (
      value !== null &&
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    ) {
      throw new Error(`Unsupported D1 parameter type at index ${idx}: ${typeof value}`);
    }
    return value;
  });
}

function toSqliteInputValue(value: D1Param): string | number | null {
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  return value;
}

function statementReturnsRows(
  stmt: { columns?: () => unknown[] },
  sql: string
): boolean {
  if (typeof stmt.columns === "function") {
    return stmt.columns().length > 0;
  }
  return /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(sql) || /\bRETURNING\b/i.test(sql);
}

export async function createSqliteD1Adapter(dbPathOrMemory: string): Promise<D1Adapter> {
  assertServerOnly();
  const targetPath = dbPathOrMemory.trim() || ":memory:";
  const sqliteMod = await import(/* webpackIgnore: true */ "node:sqlite");
  const db = new sqliteMod.DatabaseSync(targetPath);
  db.exec("PRAGMA foreign_keys = ON;");

  const runStatement = <T = Record<string, unknown>>(
    sql: string,
    params?: readonly D1Param[],
    forceExecute = false
  ): D1QueryResult<T> => {
    const normalized = normalizeParams(params).map(toSqliteInputValue);
    const stmt = db.prepare(sql);
    if (!forceExecute && statementReturnsRows(stmt, sql)) {
      const rawRows = stmt.all(...normalized);
      const rows = rawRows.map((row) => ({ ...row }) as T);
      return {
        success: true,
        results: rows,
        meta: {
          rows_read: rows.length,
        },
      };
    }
    const info = stmt.run(...normalized);
    const changes = Number(info.changes ?? 0);
    const lastRowId = Number(info.lastInsertRowid ?? 0);
    return {
      success: true,
      results: [],
      meta: {
        changes,
        last_row_id: lastRowId,
        rows_written: changes,
      },
    };
  };

  return {
    async query<T = Record<string, unknown>>(
      sql: string,
      params?: readonly D1Param[]
    ): Promise<D1QueryResult<T>> {
      return runStatement<T>(sql, params, false);
    },

    async execute(
      sql: string,
      params?: readonly D1Param[]
    ): Promise<D1QueryResult<Record<string, unknown>>> {
      return runStatement<Record<string, unknown>>(sql, params, true);
    },

    async batch(statements: ReadonlyArray<D1Statement>): Promise<D1QueryResult[]> {
      if (statements.length === 0) {
        return [];
      }
      db.exec("BEGIN IMMEDIATE;");
      try {
        const results: D1QueryResult[] = [];
        for (const item of statements) {
          results.push(runStatement(item.sql, item.params, false));
        }
        db.exec("COMMIT;");
        return results;
      } catch (err) {
        try {
          db.exec("ROLLBACK;");
        } catch {
          // Ignore rollback failure if transaction was already aborted.
        }
        throw err;
      }
    },

    close(): void {
      db.close();
    },
  };
}

async function resolveAdapter(): Promise<D1Adapter | null> {
  if (testAdapter) {
    return testAdapter;
  }
  const sqlitePath = getSqlitePath();
  if (sqlitePath) {
    if (cachedSqlitePath !== sqlitePath || !cachedSqliteAdapterPromise) {
      cachedSqlitePath = sqlitePath;
      cachedSqliteAdapterPromise = createSqliteD1Adapter(sqlitePath);
    }
    return cachedSqliteAdapterPromise;
  }
  return null;
}

async function callD1RestApi<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<Array<D1QueryResult<T>>> {
  const cfg = getD1RestConfig();
  if (!cfg) {
    throw new Error("Cloudflare D1 REST credentials are not configured.");
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(cfg.databaseId)}/query`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as CloudflareD1ApiResponse<T> | null;
  if (!response.ok || !payload || payload.success === false) {
    const firstMsg =
      payload?.errors?.[0]?.message ??
      `Cloudflare D1 request failed with HTTP ${response.status}`;
    throw new Error(`D1 query error: ${firstMsg}`);
  }

  const rawResults = Array.isArray(payload.result) ? payload.result : [];
  return rawResults.map((entry) => {
    if (entry.success === false) {
      throw new Error("D1 statement execution returned success=false");
    }
    return {
      success: true,
      results: Array.isArray(entry.results) ? entry.results : [],
      meta: entry.meta,
    };
  });
}

export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: readonly D1Param[] = []
): Promise<D1QueryResult<T>> {
  assertServerOnly();
  const normalized = normalizeParams(params);
  const adapter = await resolveAdapter();
  if (adapter) {
    return adapter.query<T>(sql, normalized);
  }
  const results = await callD1RestApi<T>({ sql, params: normalized });
  return (
    results[0] ?? {
      success: true,
      results: [],
    }
  );
}

export async function d1Execute(
  sql: string,
  params: readonly D1Param[] = []
): Promise<D1QueryResult<Record<string, unknown>>> {
  assertServerOnly();
  const normalized = normalizeParams(params);
  const adapter = await resolveAdapter();
  if (adapter) {
    return adapter.execute(sql, normalized);
  }
  const results = await callD1RestApi<Record<string, unknown>>({
    sql,
    params: normalized,
  });
  return (
    results[0] ?? {
      success: true,
      results: [],
    }
  );
}

export async function d1Batch(
  statements: ReadonlyArray<D1Statement>
): Promise<D1QueryResult[]> {
  assertServerOnly();
  if (statements.length === 0) {
    return [];
  }
  const normalizedStatements = statements.map((st) => ({
    sql: st.sql,
    params: normalizeParams(st.params),
  }));
  const adapter = await resolveAdapter();
  if (adapter) {
    return adapter.batch(normalizedStatements);
  }
  return callD1RestApi({ batch: normalizedStatements });
}
