/**
 * Batch B Security, Auth0 OIDC PKCE, Rate Limiting, Cloud Sync LWW & Admin CMS tests.
 * Compiles TypeScript modules from apps/web/src into a temporary directory via tsc,
 * hooks Module._resolveFilename for @/* and Next.js shims, and runs with node:test
 * + node:sqlite in-memory D1 adapter.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const APPS_WEB_DIR = path.join(REPO_ROOT, "apps", "web");
const APPS_WEB_SRC = path.join(APPS_WEB_DIR, "src");
const APPS_WEB_NODE_MODULES = path.join(APPS_WEB_DIR, "node_modules");
const MIGRATION_SQL_PATH = path.join(
  REPO_ROOT,
  "infra",
  "d1",
  "migrations",
  "0001_shipmap_schema.sql"
);

const require = createRequire(import.meta.url);

let tempCompileDir = "";
let origResolveFilename = null;

function collectTargetTsFiles() {
  const targets = [];
  const libDir = path.join(APPS_WEB_SRC, "lib");
  for (const entry of fs.readdirSync(libDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".ts")) {
      targets.push(path.join(libDir, entry.name));
    }
  }

  const apiDir = path.join(APPS_WEB_SRC, "app", "api");
  if (fs.existsSync(apiDir)) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && entry.name.endsWith(".ts")) {
          targets.push(full);
        }
      }
    };
    walk(apiDir);
  }
  return targets.sort();
}

function writeNextShims(outDir) {
  const shimsDir = path.join(outDir, "__shims");
  fs.mkdirSync(shimsDir, { recursive: true });

  const nextServerShim = `
"use strict";

function parseCookieHeader(header) {
  const map = new Map();
  if (!header) return map;
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) {
      try {
        map.set(name, decodeURIComponent(val));
      } catch {
        map.set(name, val);
      }
    }
  }
  return map;
}

function serializeCookie(name, value, opts = {}) {
  const parts = [name + "=" + encodeURIComponent(String(value))];
  parts.push("Path=" + (opts.path || "/"));
  if (opts.maxAge !== undefined) parts.push("Max-Age=" + Math.floor(opts.maxAge));
  if (opts.expires instanceof Date) parts.push("Expires=" + opts.expires.toUTCString());
  if (opts.httpOnly) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  if (opts.sameSite) {
    const s = String(opts.sameSite);
    parts.push("SameSite=" + s.charAt(0).toUpperCase() + s.slice(1).toLowerCase());
  }
  return parts.join("; ");
}

function createResponseCookies(headers) {
  const store = new Map();
  return {
    get(name) {
      return store.get(name);
    },
    getAll() {
      return Array.from(store.values());
    },
    has(name) {
      return store.has(name);
    },
    set(nameOrObj, value, options) {
      let name = nameOrObj;
      let val = value;
      let opts = options || {};
      if (typeof nameOrObj === "object" && nameOrObj !== null) {
        name = nameOrObj.name;
        val = nameOrObj.value;
        opts = nameOrObj;
      }
      const record = { name, value: String(val), ...opts };
      store.set(name, record);
      headers.append("set-cookie", serializeCookie(name, val, opts));
      return this;
    },
    delete(nameOrObj) {
      const name = typeof nameOrObj === "string" ? nameOrObj : nameOrObj.name;
      const opts = typeof nameOrObj === "object" && nameOrObj !== null ? nameOrObj : {};
      store.delete(name);
      headers.append("set-cookie", serializeCookie(name, "", { ...opts, maxAge: 0, expires: new Date(0) }));
      return this;
    },
  };
}

class NextRequest extends Request {
  constructor(input, init = {}) {
    const nextInit = { ...init };
    if (nextInit.body !== undefined && nextInit.duplex === undefined) {
      nextInit.duplex = "half";
    }
    super(input, nextInit);
    this.nextUrl = new URL(this.url);
    const parsed = parseCookieHeader(this.headers.get("cookie"));
    this.cookies = {
      get(name) {
        if (!parsed.has(name)) return undefined;
        return { name, value: parsed.get(name) };
      },
      getAll() {
        return Array.from(parsed.entries()).map(([name, value]) => ({ name, value }));
      },
      has(name) {
        return parsed.has(name);
      },
    };
  }
}

class NextResponse extends Response {
  constructor(body, init = {}) {
    super(body, init);
    this.cookies = createResponseCookies(this.headers);
  }

  static json(data, init = {}) {
    const headers = new Headers(init.headers || {});
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json; charset=utf-8");
    }
    return new NextResponse(JSON.stringify(data), { ...init, headers });
  }

  static redirect(url, init) {
    const status = typeof init === "number" ? init : (init && init.status) || 307;
    const headers = new Headers((typeof init === "object" && init ? init.headers : undefined) || {});
    headers.set("location", url instanceof URL ? url.toString() : String(url));
    return new NextResponse(null, { status, headers });
  }

  static next(init = {}) {
    return new NextResponse(null, init);
  }
}

module.exports = { NextRequest, NextResponse };
`;

  const nextHeadersShim = `
"use strict";

function getCookieJar() {
  if (!globalThis.__shipmapTestCookieJar) {
    globalThis.__shipmapTestCookieJar = new Map();
  }
  return globalThis.__shipmapTestCookieJar;
}

async function cookies() {
  const jar = getCookieJar();
  return {
    get(name) {
      if (!jar.has(name)) return undefined;
      return { name, value: jar.get(name) };
    },
    getAll() {
      return Array.from(jar.entries()).map(([name, value]) => ({ name, value }));
    },
    has(name) {
      return jar.has(name);
    },
    set(name, value) {
      jar.set(name, String(value));
    },
    delete(name) {
      jar.delete(name);
    },
  };
}

async function headers() {
  return new Headers(globalThis.__shipmapTestHeaders || {});
}

module.exports = { cookies, headers };
`;

  const nextCacheShim = `
"use strict";
function revalidatePath() {}
function revalidateTag() {}
module.exports = { revalidatePath, revalidateTag };
`;

  const reactShim = `
"use strict";
function cache(fn) { return fn; }
module.exports = { cache };
`;

  const serverShimPath = path.join(shimsDir, "next_server.cjs");
  const headersShimPath = path.join(shimsDir, "next_headers.cjs");
  const cacheShimPath = path.join(shimsDir, "next_cache.cjs");
  const reactShimPath = path.join(shimsDir, "react_cache.cjs");
  fs.writeFileSync(serverShimPath, nextServerShim, "utf8");
  fs.writeFileSync(headersShimPath, nextHeadersShim, "utf8");
  fs.writeFileSync(cacheShimPath, nextCacheShim, "utf8");
  fs.writeFileSync(reactShimPath, reactShim, "utf8");
  return { serverShimPath, headersShimPath, cacheShimPath, reactShimPath };
}

function compileAndInstallResolver() {
  tempCompileDir = fs.mkdtempSync(path.join(os.tmpdir(), "shipmap-batch-b-test-"));
  const tsFiles = collectTargetTsFiles();
  const tsconfigPath = path.join(tempCompileDir, "tsconfig.json");

  fs.writeFileSync(
    tsconfigPath,
    JSON.stringify(
      {
        compilerOptions: {
          target: "es2022",
          module: "commonjs",
          moduleResolution: "node",
          esModuleInterop: true,
          skipLibCheck: true,
          strict: true,
          noEmit: false,
          outDir: tempCompileDir,
          rootDir: APPS_WEB_SRC,
          baseUrl: APPS_WEB_DIR,
          paths: {
            "@/*": ["./src/*"],
          },
          typeRoots: [path.join(APPS_WEB_NODE_MODULES, "@types")],
        },
        files: tsFiles,
      },
      null,
      2
    ),
    "utf8"
  );

  const tscBin = path.join(APPS_WEB_NODE_MODULES, "typescript", "bin", "tsc");
  const res = spawnSync(process.execPath, [tscBin, "-p", tsconfigPath], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    throw new Error(
      `tsc compilation failed (exit ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
  }

  const { serverShimPath, headersShimPath, cacheShimPath, reactShimPath } =
    writeNextShims(tempCompileDir);
  origResolveFilename = Module._resolveFilename;

  Module._resolveFilename = function patchedResolve(request, parent, isMain, options) {
    if (request === "next/server") {
      return serverShimPath;
    }
    if (request === "next/headers") {
      return headersShimPath;
    }
    if (request === "next/cache") {
      return cacheShimPath;
    }
    if (request === "react") {
      return reactShimPath;
    }
    if (request.startsWith("@/")) {
      const mapped = path.join(tempCompileDir, request.slice(2));
      return origResolveFilename.call(this, mapped, parent, isMain, options);
    }
    try {
      return origResolveFilename.call(this, request, parent, isMain, options);
    } catch (err) {
      if (
        !request.startsWith(".") &&
        !request.startsWith("/") &&
        !path.isAbsolute(request) &&
        !request.startsWith("node:")
      ) {
        const fallbackParent = {
          id: path.join(APPS_WEB_DIR, "__virtual__.js"),
          filename: path.join(APPS_WEB_DIR, "__virtual__.js"),
          paths: [APPS_WEB_NODE_MODULES],
        };
        return origResolveFilename.call(this, request, fallbackParent, isMain, options);
      }
      throw err;
    }
  };
}

function cleanupTempDir() {
  if (origResolveFilename) {
    Module._resolveFilename = origResolveFilename;
    origResolveFilename = null;
  }
  if (tempCompileDir && fs.existsSync(tempCompileDir)) {
    fs.rmSync(tempCompileDir, { recursive: true, force: true });
    tempCompileDir = "";
  }
}

process.on("exit", cleanupTempDir);

function loadCompiled(relFromSrcWithoutExt) {
  return require(path.join(tempCompileDir, `${relFromSrcWithoutExt}.js`));
}

function setTestCookieJar(entries) {
  const jar = new Map();
  for (const [k, v] of Object.entries(entries)) {
    if (v !== undefined && v !== null) {
      jar.set(k, String(v));
    }
  }
  globalThis.__shipmapTestCookieJar = jar;
}

function clearTestCookieJar() {
  globalThis.__shipmapTestCookieJar = new Map();
}

function extractCookiesFromSetCookie(res) {
  const jar = {};
  const rawList =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")]
        : [];
  for (const line of rawList) {
    const first = line.split(";")[0] || "";
    const eq = first.indexOf("=");
    if (eq > 0) {
      const k = first.slice(0, eq).trim();
      const v = decodeURIComponent(first.slice(eq + 1).trim());
      jar[k] = v;
    }
  }
  return jar;
}

function makeCookieHeader(jar) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");
}

async function applySchemaToAdapter(adapter) {
  const ddl = fs.readFileSync(MIGRATION_SQL_PATH, "utf8");
  const statements = ddl
    .split(/;\s*\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("--"));
  for (const stmt of statements) {
    await adapter.execute(stmt);
  }
}

async function seedMinimalCurriculum(adapter) {
  const ts = "2026-01-01T00:00:00Z";
  await adapter.execute(
    `INSERT INTO sources (id, type, title, authors_json, year, isbn, publisher, url, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "ddia-kleppmann",
      "book",
      "Designing Data-Intensive Applications",
      JSON.stringify(["Martin Kleppmann"]),
      2017,
      "978-1449373320",
      "O'Reilly Media",
      "https://dataintensive.net/",
      ts,
    ]
  );

  const quiz = [
    {
      id: "quiz-one-alpha",
      question: "What does atomic write-rename guarantee during a crash?",
      expected_answer: "Readers see either the complete old file or complete new file.",
      explanation: "POSIX rename swaps directory entries atomically within a filesystem.",
      common_misconception: "Opening a file with w mode does not protect against partial writes.",
    },
    {
      id: "quiz-two-beta",
      question: "Why must the temporary file reside in the same directory?",
      expected_answer: "So os.replace executes on the same filesystem without EXDEV.",
      explanation: "Cross-filesystem renames fail or degrade to non-atomic copy-delete.",
      common_misconception: "Using /tmp often crosses mount boundaries on Linux systems.",
    },
    {
      id: "quiz-three-gamma",
      question: "When should fsync be called during an atomic file save?",
      expected_answer: "Before closing and renaming the temporary file to the target path.",
      explanation: "Flushing data blocks before rename avoids zero-length files after crash.",
      common_misconception: "Calling flush in Python only flushes user-space buffers.",
    },
  ];

  const conceptLaymanSteps = [
    {
      title: "Write changes to a temporary sibling file",
      explanation: "Save the full updated content into a new temp file in the same folder first.",
      analogy: "Like writing a clean replacement page before swapping it into a binder.",
    },
    {
      title: "Flush data safely to storage",
      explanation: "Force the operating system to write buffered bytes to disk before moving on.",
    },
    {
      title: "Swap the file name in one step",
      explanation: "Replace the target path atomically so readers never see a half-written file.",
    },
  ];

  await adapter.execute(
    `INSERT INTO concepts (id, title, definition, layman_steps_json, tags_json, sources_json, quiz_json, license, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "atomic-file-writes",
      "Atomic File Writes",
      "Writing updates to a sibling temp file, flushing to disk, and replacing the target path atomically.",
      JSON.stringify(conceptLaymanSteps),
      JSON.stringify(["persistence", "reliability"]),
      JSON.stringify([{ source_id: "ddia-kleppmann", section: "Chapter 3" }]),
      JSON.stringify(quiz),
      "CC-BY-4.0",
      ts,
    ]
  );

  await adapter.execute(
    `INSERT INTO tracks (id, number, title, tagline, status, core_focus_json, primary_stack_json, builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "00-foundation",
      "00",
      "Shared Engineering Foundation",
      "Core software craftsmanship across CLI reliability, HTTP resilience, and relational data modeling.",
      "active",
      JSON.stringify(["Atomic persistence"]),
      JSON.stringify(["Python", "SQLite"]),
      JSON.stringify([]),
      JSON.stringify([]),
      "CC-BY-4.0",
      0,
      ts,
    ]
  );

  await adapter.execute(
    `INSERT INTO tracks (id, number, title, tagline, status, core_focus_json, primary_stack_json, builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "01-core-sde",
      "01",
      "Core Systems & Backend Engineering",
      "Build production services, queues, and storage engines on top of the foundation track.",
      "active",
      JSON.stringify(["Service architecture"]),
      JSON.stringify(["TypeScript"]),
      JSON.stringify(["00-foundation"]),
      JSON.stringify([]),
      "CC-BY-4.0",
      1,
      ts,
    ]
  );

  await adapter.execute(
    `INSERT INTO projects (id, track_id, title, difficulty, stage, estimated_hours, runtime_tier, stack_json, builds_on_json, first_pass, final_capstone, read_and_investigate_json, overview_md, plain_english_summary, license, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "cli-http-task-runner",
      "00-foundation",
      "CLI Task Runner",
      "foundation",
      "beginner",
      6,
      "wasm",
      JSON.stringify(["Python 3.11+"]),
      JSON.stringify([]),
      "Build an atomic JSON task store with CLI status transitions and exponential backoff.",
      "Combine the atomic store and resilient HTTP client into a dispatch command.",
      JSON.stringify([
        {
          repo: "encode/httpx",
          url: "https://github.com/encode/httpx",
          target_paths: ["httpx/_exceptions.py"],
          focus_question: "How does httpx distinguish transport errors from HTTP status errors?",
        },
      ]),
      "# CLI Task Runner\n\nBuild an atomic task store.",
      "A command-line tool that saves tasks safely without corrupting files during crashes.",
      "CC-BY-4.0",
      0,
      ts,
    ]
  );

  await adapter.execute(
    `INSERT INTO projects (id, track_id, title, difficulty, stage, estimated_hours, runtime_tier, stack_json, builds_on_json, first_pass, final_capstone, read_and_investigate_json, overview_md, plain_english_summary, license, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "sql-expense-ledger",
      "00-foundation",
      "SQL Expense Ledger",
      "foundation",
      "beginner",
      6,
      "wasm",
      JSON.stringify(["SQLite"]),
      JSON.stringify(["cli-http-task-runner"]),
      "Build a relational ledger with forward-only migrations and idempotent entries.",
      "Finish with monthly reporting queries and CSV export verification.",
      JSON.stringify([
        {
          repo: "simonw/sqlite-utils",
          url: "https://github.com/simonw/sqlite-utils",
          target_paths: ["sqlite_utils/db.py"],
          focus_question: "How does sqlite-utils parameterize schema and query builders?",
        },
      ]),
      "# SQL Expense Ledger\n\nBuild a SQLite ledger.",
      "A database-backed expense tracker with safe migrations and fast monthly reports.",
      "CC-BY-4.0",
      1,
      ts,
    ]
  );

  await adapter.execute(
    `INSERT INTO exercises (id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier, concepts_json, try_first_json, scope_guardrails_json, verification_spec_json, starter_files_json, test_files_json, prompt_md, layman_steps_json, license, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "cli-http-task-runner/01-atomic-task-store",
      "cli-http-task-runner",
      "01-atomic-task-store",
      "Atomic JSON Task Store",
      1,
      "beginner",
      60,
      "wasm",
      JSON.stringify(["atomic-file-writes"]),
      JSON.stringify(["Trace crash behavior during open('w') vs os.replace."]),
      JSON.stringify(["Do not introduce SQLite in this exercise."]),
      JSON.stringify({
        mode: "unit_tests",
        command: "pytest tests/test_task_store.py -v",
        rubric: ["Atomic save leaves zero leftover temp files."],
      }),
      JSON.stringify([{ path: "task_store.py", content: "def save_tasks():\n    pass\n" }]),
      JSON.stringify([{ path: "test_task_store.py", content: "def test_ok():\n    assert True\n" }]),
      "# Atomic Task Store\n\nImplement atomic save.",
      JSON.stringify(conceptLaymanSteps),
      "CC-BY-4.0",
      ts,
    ]
  );
  // Ensure exercise has valid 3 unique concept references? Keep 1-3 concepts valid in SQLite;
  // for full validation we'll also add 2 more concepts if needed.
}

function makeSignedIdToken({ privateKey, kid, issuer, audience, sub, email, emailVerified = true, name = "Test User", picture = "https://example.com/p.png", nonce, roles, rolesClaim = "https://shipmap.dev/roles", expOffsetSec = 3600 }) {
  const header = { alg: "RS256", typ: "JWT", kid };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: issuer,
    aud: audience,
    sub,
    email,
    email_verified: emailVerified,
    name,
    picture,
    iat: now,
    exp: now + expOffsetSec,
  };
  if (nonce !== undefined) payload.nonce = nonce;
  if (roles !== undefined) payload[rolesClaim] = roles;

  const hB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const pB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${hB64}.${pB64}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${sig}`;
}

describe("Batch B Security, Auth0, Rate Limiting, Sync & Admin CMS", () => {
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;

  before(() => {
    compileAndInstallResolver();
  });

  after(() => {
    globalThis.fetch = savedFetch;
    clearTestCookieJar();
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
    try {
      const d1 = loadCompiled("lib/d1-client");
      d1.setD1TestAdapter(null);
    } catch {
      // Ignore if not loaded
    }
    cleanupTempDir();
  });

  function resetEnv(overrides = {}) {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_D1_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_D1_DATABASE_ID;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_D1_API_TOKEN;
    delete process.env.SHIPMAP_SQLITE_PATH;
    delete process.env.AUTH0_DOMAIN;
    delete process.env.AUTH0_CLIENT_ID;
    delete process.env.AUTH0_CLIENT_SECRET;
    delete process.env.AUTH0_SECRET;
    delete process.env.AUTH0_BASE_URL;
    delete process.env.AUTH0_ROLES_CLAIM;
    delete process.env.ADMIN_EMAILS;
    Object.assign(process.env, overrides);
  }

  test("security.ts: payload caps, streaming/UTF-8 413, CSRF origin 403, and markdown sanitization", async () => {
    const security = loadCompiled("lib/security");
    const { NextRequest } = require("next/server");

    assert.equal(security.MAX_SYNC_PAYLOAD_BYTES, 262_144);
    assert.equal(security.MAX_DISCUSSION_BYTES, 4_096);
    assert.equal(security.MAX_ADMIN_PAYLOAD_BYTES, 524_288);

    // 1. Valid JSON within limit
    const okReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://shipmap.test",
      },
      body: JSON.stringify({ hello: "world" }),
    });
    const okResult = await security.readJsonWithSizeLimit(okReq, 1024);
    assert.equal(okResult.ok, true);
    assert.deepEqual(okResult.data, { hello: "world" });

    // 2. Oversized Content-Length header -> 413
    const bigHeaderReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(security.MAX_SYNC_PAYLOAD_BYTES + 1),
      },
      body: "{}",
    });
    const bigHeaderRes = await security.readJsonWithSizeLimit(
      bigHeaderReq,
      security.MAX_SYNC_PAYLOAD_BYTES
    );
    assert.equal(bigHeaderRes.ok, false);
    assert.equal(bigHeaderRes.status ?? bigHeaderRes.response?.status, 413);

    // 3. Multi-byte UTF-8 streaming body exceeding limit without Content-Length -> 413
    const encoder = new TextEncoder();
    const multiByteStr = "\u{1F680}".repeat(1200); // 4800 bytes > 4096 even though .length is 2400
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(JSON.stringify({ msg: multiByteStr })));
        controller.close();
      },
    });
    const streamReq = new NextRequest("https://shipmap.test/api/discussions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
    });
    const streamRes = await security.readJsonWithSizeLimit(
      streamReq,
      security.MAX_DISCUSSION_BYTES
    );
    assert.equal(streamRes.ok, false);
    assert.equal(streamRes.status ?? streamRes.response?.status, 413);

    // 4. CSRF origin verification
    const validCsrfReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: { origin: "https://shipmap.test", host: "shipmap.test" },
    });
    const validCsrf = security.verifyCsrfOrigin(validCsrfReq);
    assert.equal(validCsrf.ok, true);

    const missingOriginReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: { host: "shipmap.test" },
    });
    const missingOriginRes = security.verifyCsrfOrigin(missingOriginReq);
    assert.equal(missingOriginRes.ok, false);
    assert.equal(missingOriginRes.status ?? missingOriginRes.response?.status, 403);

    const evilOriginReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "shipmap.test" },
    });
    const evilOriginRes = security.verifyCsrfOrigin(evilOriginReq);
    assert.equal(evilOriginRes.ok, false);
    assert.equal(evilOriginRes.status ?? evilOriginRes.response?.status, 403);

    const evilRefererReq = new NextRequest("https://shipmap.test/api/sync", {
      method: "POST",
      headers: { referer: "https://evil.example/phish", host: "shipmap.test" },
    });
    const evilRefererRes = security.verifyCsrfOrigin(evilRefererReq);
    assert.equal(evilRefererRes.ok, false);
    assert.equal(evilRefererRes.status ?? evilRefererRes.response?.status, 403);

    // 5. Markdown XSS sanitization preserves legitimate markdown & wikilinks
    const dirty = [
      "# Notes on [[atomic-file-writes]]",
      "",
      "Use `os.replace` safely.",
      '<script>alert("xss")</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<img src="x" onerror="alert(1)" />',
      "<svg/onload=alert(1)>",
      "<img/src=x/onerror=alert(1)>",
      '<img src="x"onerror="alert(1)">',
      "[x](<javascript:alert(1)>)",
      "[x](javascript:alert(1))",
      "[click me](javascript:alert(1))",
      "[safe](https://en.wikipedia.org/wiki/Foo_(bar))",
      "[safe link](https://example.com/docs)",
    ].join("\n");
    const cleaned = security.sanitizeMarkdownInput(dirty);
    assert.ok(cleaned.includes("# Notes on [[atomic-file-writes]]"));
    assert.ok(cleaned.includes("Use `os.replace` safely."));
    assert.ok(cleaned.includes("[safe](https://en.wikipedia.org/wiki/Foo_(bar))"));
    assert.ok(cleaned.includes("[safe link](https://example.com/docs)"));
    assert.ok(cleaned.includes("[x](#)"));
    assert.ok(!cleaned.includes("[x](#))"));
    assert.ok(!/<script/i.test(cleaned));
    assert.ok(!/<iframe/i.test(cleaned));
    assert.ok(!/\bonerror\s*=/i.test(cleaned));
    assert.ok(!/\bonload\s*=/i.test(cleaned));
    assert.ok(!/javascript:/i.test(cleaned));

    const wikiClean = security.sanitizeMarkdownInput("See [[wikilink]] and [x](javascript:alert(1))");
    assert.equal(wikiClean, "See [[wikilink]] and [x](#)");

    // 6. Strict CSRF with AUTH0_BASE_URL configured rejects spoofed Host + Origin
    const prevBaseUrl = process.env.AUTH0_BASE_URL;
    process.env.AUTH0_BASE_URL = "https://shipmap.test";
    try {
      const spoofedReq = new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: {
          host: "evil.com",
          origin: "https://evil.com",
        },
      });
      const spoofedRes = security.verifyCsrfOrigin(spoofedReq);
      assert.equal(spoofedRes.ok, false);
      assert.equal(spoofedRes.status, 403);

      const validBaseReq = new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: {
          host: "evil.com",
          origin: "https://shipmap.test",
        },
      });
      const validBaseRes = security.verifyCsrfOrigin(validBaseReq);
      assert.equal(validBaseRes.ok, true);
    } finally {
      if (prevBaseUrl === undefined) delete process.env.AUTH0_BASE_URL;
      else process.env.AUTH0_BASE_URL = prevBaseUrl;
    }
  });

  test("auth0.ts: AES-256-GCM cookie sealing rejects tampering/expiry & requireAdminSession RBAC", async () => {
    const testSecret = crypto.randomBytes(32).toString("hex");
    resetEnv({
      AUTH0_DOMAIN: "shipmap-test.us.auth0.com",
      AUTH0_CLIENT_ID: "test-client-id",
      AUTH0_CLIENT_SECRET: "test-client-secret-placeholder",
      AUTH0_SECRET: testSecret,
      ADMIN_EMAILS: "admin@shipmap.dev, Lead@ShipMap.dev",
    });

    const auth0 = loadCompiled("lib/auth0");
    const { NextRequest } = require("next/server");

    assert.equal(auth0.isAuth0Configured(), true);

    const payload = {
      sub: "google-oauth2|12345",
      email: "admin@shipmap.dev",
      emailVerified: true,
      name: "Admin",
      roles: ["learner"],
      role: "admin",
      iat: Date.now(),
      exp: Date.now() + 60_000,
    };

    const sealed = await auth0.sealEncryptedCookie(
      payload,
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    assert.equal(typeof sealed, "string");
    const unsealed = await auth0.unsealEncryptedCookie(
      sealed,
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    assert.equal(unsealed?.sub, payload.sub);

    // Wrong purpose (AAD mismatch)
    assert.equal(
      await auth0.unsealEncryptedCookie(sealed, auth0.AUTH0_TX_COOKIE, testSecret),
      null
    );

    // Wrong secret
    assert.equal(
      await auth0.unsealEncryptedCookie(
        sealed,
        auth0.AUTH0_SESSION_COOKIE,
        "wrong-secret-0000000000000000"
      ),
      null
    );

    // Tampered ciphertext / IV
    const raw = Buffer.from(sealed, "base64url");
    const tamperedCipher = Buffer.from(raw);
    tamperedCipher[tamperedCipher.length - 1] ^= 0xff;
    assert.equal(
      await auth0.unsealEncryptedCookie(
        tamperedCipher.toString("base64url"),
        auth0.AUTH0_SESSION_COOKIE,
        testSecret
      ),
      null
    );

    const tamperedIv = Buffer.from(raw);
    tamperedIv[0] ^= 0xff;
    assert.equal(
      await auth0.unsealEncryptedCookie(
        tamperedIv.toString("base64url"),
        auth0.AUTH0_SESSION_COOKIE,
        testSecret
      ),
      null
    );

    // Expired token
    const expiredToken = await auth0.sealEncryptedCookie(
      { ...payload, exp: Date.now() - 1000 },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    assert.equal(
      await auth0.unsealEncryptedCookie(
        expiredToken,
        auth0.AUTH0_SESSION_COOKIE,
        testSecret
      ),
      null
    );

    // Deterministic redirect URI
    const forwardedReq = new NextRequest("http://localhost:3000/api/auth/login", {
      headers: {
        "x-forwarded-proto": "https",
        host: "shipmap.example.com",
      },
    });
    assert.equal(
      auth0.resolveAuth0RedirectUri(forwardedReq),
      "https://shipmap.example.com/api/auth/callback"
    );

    // requireAdminSession(): 401 when unauthenticated
    clearTestCookieJar();
    const unauthAdmin = await auth0.requireAdminSession(
      new NextRequest("https://shipmap.test/api/admin/curriculum")
    );
    assert.equal(unauthAdmin.ok, false);
    assert.equal(unauthAdmin.status, 401);

    // requireAdminSession(): 403 for non-admin learner
    const learnerToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|learner",
        email: "learner@shipmap.dev",
        emailVerified: true,
        name: "Learner",
        roles: ["learner"],
        role: "learner",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: learnerToken });
    const learnerReq = new NextRequest("https://shipmap.test/api/admin/curriculum", {
      headers: { cookie: makeCookieHeader({ shipmap_auth0_session: learnerToken }) },
    });
    const learnerRes = await auth0.requireAdminSession(learnerReq);
    assert.equal(learnerRes.ok, false);
    assert.equal(learnerRes.status, 403);

    // requireAdminSession(): 200 ok for ADMIN_EMAILS allowlisted user (verified email)
    setTestCookieJar({ shipmap_auth0_session: sealed });
    const adminReq = new NextRequest("https://shipmap.test/api/admin/curriculum", {
      headers: { cookie: makeCookieHeader({ shipmap_auth0_session: sealed }) },
    });
    const adminRes = await auth0.requireAdminSession(adminReq);
    assert.equal(adminRes.ok, true);
    assert.equal(adminRes.user.sub, payload.sub);

    // requireAdminSession(): strict emailVerified === true enforcement for ADMIN_EMAILS
    assert.equal(auth0.resolveUserRole("admin@shipmap.dev", undefined, []), "learner");
    assert.equal(auth0.resolveUserRole("admin@shipmap.dev", false, []), "learner");
    assert.equal(auth0.resolveUserRole("admin@shipmap.dev", true, []), "admin");

    for (const badVerified of [undefined, false]) {
      const unverifiedAdminToken = await auth0.sealEncryptedCookie(
        {
          sub: "google-oauth2|unverified-admin",
          email: "admin@shipmap.dev",
          ...(badVerified === undefined ? {} : { emailVerified: badVerified }),
          name: "Unverified Admin",
          roles: [],
          role: "learner",
          iat: Date.now(),
          exp: Date.now() + 60_000,
        },
        auth0.AUTH0_SESSION_COOKIE,
        testSecret
      );
      setTestCookieJar({ shipmap_auth0_session: unverifiedAdminToken });
      const unverifiedReq = new NextRequest("https://shipmap.test/api/admin/curriculum", {
        headers: { cookie: makeCookieHeader({ shipmap_auth0_session: unverifiedAdminToken }) },
      });
      const unverifiedRes = await auth0.requireAdminSession(unverifiedReq);
      assert.equal(unverifiedRes.ok, false);
      assert.equal(unverifiedRes.status, 403);
    }

    // requireAdminSession(): 200 ok for roles: ["admin"] claim even if email not in ADMIN_EMAILS
    const roleAdminToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|role-admin",
        email: "other@shipmap.dev",
        emailVerified: true,
        name: "Role Admin",
        roles: ["admin"],
        role: "admin",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: roleAdminToken });
    const roleAdminReq = new NextRequest("https://shipmap.test/api/admin/curriculum", {
      headers: { cookie: makeCookieHeader({ shipmap_auth0_session: roleAdminToken }) },
    });
    const roleAdminRes = await auth0.requireAdminSession(roleAdminReq);
    assert.equal(roleAdminRes.ok, true);

    // requireAdminSession(): 401 when Auth0 unconfigured
    resetEnv();
    assert.equal(auth0.isAuth0Configured(), false);
    const unconfRes = await auth0.requireAdminSession(adminReq);
    assert.equal(unconfRes.ok, false);
    assert.equal(unconfRes.status, 401);
  });

  test("Auth0 PKCE OIDC flow (/api/auth/login, callback, me, logout) + RS256 JWKS verification", async () => {
    const testSecret = crypto.randomBytes(32).toString("hex");
    const domain = "shipmap-test.us.auth0.com";
    const clientId = "pkce-client-id";
    resetEnv({
      AUTH0_DOMAIN: domain,
      AUTH0_CLIENT_ID: clientId,
      AUTH0_CLIENT_SECRET: "pkce-client-secret-placeholder",
      AUTH0_SECRET: testSecret,
      AUTH0_BASE_URL: "https://shipmap.test",
      ADMIN_EMAILS: "admin@shipmap.dev",
    });

    const d1 = loadCompiled("lib/d1-client");
    const adapter = await d1.createSqliteD1Adapter(":memory:");
    await applySchemaToAdapter(adapter);
    d1.setD1TestAdapter(adapter);

    const auth0 = loadCompiled("lib/auth0");
    const loginRoute = loadCompiled("app/api/auth/login/route");
    const callbackRoute = loadCompiled("app/api/auth/callback/route");
    const meRoute = loadCompiled("app/api/auth/me/route");
    const logoutRoute = loadCompiled("app/api/auth/logout/route");
    const { NextRequest } = require("next/server");

    // 1. GET /api/auth/me unauthenticated -> always 200 OK
    clearTestCookieJar();
    const meBefore = await meRoute.GET(new NextRequest("https://shipmap.test/api/auth/me"));
    assert.equal(meBefore.status, 200);
    const meBeforeJson = await meBefore.json();
    assert.equal(meBeforeJson.configured, true);
    assert.equal(meBeforeJson.authenticated, false);

    // 2. GET /api/auth/login with Google connection + PKCE S256
    const loginRes = await loginRoute.GET(
      new NextRequest(
        "https://shipmap.test/api/auth/login?connection=google-oauth2&returnTo=/admin",
        { headers: { "x-forwarded-for": "198.51.100.1" } }
      )
    );
    assert.equal(loginRes.status, 302);
    const location = loginRes.headers.get("location");
    assert.ok(location);
    const authUrl = new URL(location);
    assert.equal(authUrl.origin, `https://${domain}`);
    assert.equal(authUrl.pathname, "/authorize");
    assert.equal(authUrl.searchParams.get("connection"), "google-oauth2");
    assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(
      authUrl.searchParams.get("redirect_uri"),
      "https://shipmap.test/api/auth/callback"
    );

    const txJar = extractCookiesFromSetCookie(loginRes);
    assert.ok(txJar.shipmap_auth0_tx);
    const txPayload = await auth0.unsealEncryptedCookie(
      txJar.shipmap_auth0_tx,
      auth0.AUTH0_TX_COOKIE,
      testSecret
    );
    assert.ok(txPayload);
    const expectedChallenge = crypto
      .createHash("sha256")
      .update(txPayload.codeVerifier)
      .digest("base64url");
    assert.equal(authUrl.searchParams.get("code_challenge"), expectedChallenge);
    assert.equal(authUrl.searchParams.get("state"), txPayload.state);

    // Open redirect attempts (protocol-relative, backslash, control chars) must be neutralized
    for (const badReturnTo of ["//evil.com", "/\\evil.com", "/foo\r\nbar"]) {
      const evilLoginRes = await loginRoute.GET(
        new NextRequest(
          `https://shipmap.test/api/auth/login?returnTo=${encodeURIComponent(badReturnTo)}`,
          { headers: { "x-forwarded-for": "198.51.100.2" } }
        )
      );
      assert.equal(evilLoginRes.status, 302);
      const evilTxJar = extractCookiesFromSetCookie(evilLoginRes);
      const evilTx = await auth0.unsealEncryptedCookie(
        evilTxJar.shipmap_auth0_tx,
        auth0.AUTH0_TX_COOKIE,
        testSecret
      );
      assert.equal(evilTx?.returnTo, "/", `Expected '/' for returnTo=${JSON.stringify(badReturnTo)}`);
    }

    // 3. Callback state mismatch -> 400
    const badStateRes = await callbackRoute.GET(
      new NextRequest("https://shipmap.test/api/auth/callback?code=abc&state=wrong-state", {
        headers: {
          cookie: makeCookieHeader({ shipmap_auth0_tx: txJar.shipmap_auth0_tx }),
          "x-forwarded-for": "198.51.100.1",
        },
      })
    );
    assert.equal(badStateRes.status, 400);

    // 4. Generate ephemeral RSA keypair for JWKS + id_token verification
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const publicJwk = {
      ...publicKey.export({ format: "jwk" }),
      kid: "test-key-1",
      use: "sig",
      alg: "RS256",
    };

    // Forged id_token (wrong nonce / wrong signature) MUST be rejected with 401 (no /userinfo bypass)
    const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const forgedIdToken = makeSignedIdToken({
      privateKey: wrongPrivateKey,
      kid: "test-key-1",
      issuer: `https://${domain}/`,
      audience: clientId,
      sub: "google-oauth2|999",
      email: "admin@shipmap.dev",
      nonce: txPayload.nonce,
    });

    let userinfoCalled = false;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u === `https://${domain}/.well-known/jwks.json`) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (u === `https://${domain}/oauth/token`) {
        return new Response(
          JSON.stringify({
            access_token: "access-token-test",
            id_token: forgedIdToken,
            token_type: "Bearer",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (u === `https://${domain}/userinfo`) {
        userinfoCalled = true;
        return new Response(
          JSON.stringify({ sub: "google-oauth2|999", email: "admin@shipmap.dev" }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    const forgedCbRes = await callbackRoute.GET(
      new NextRequest(
        `https://shipmap.test/api/auth/callback?code=auth-code-1&state=${encodeURIComponent(
          txPayload.state
        )}`,
        {
          headers: {
            cookie: makeCookieHeader({ shipmap_auth0_tx: txJar.shipmap_auth0_tx }),
            "x-forwarded-for": "198.51.100.1",
          },
        }
      )
    );
    assert.equal(forgedCbRes.status, 401);
    assert.equal(userinfoCalled, false);

    // 5. Valid RS256 id_token succeeds -> sets session cookie + upserts auth_users in D1
    const validIdToken = makeSignedIdToken({
      privateKey,
      kid: "test-key-1",
      issuer: `https://${domain}/`,
      audience: clientId,
      sub: "google-oauth2|admin-1",
      email: "admin@shipmap.dev",
      emailVerified: true,
      name: "Admin User",
      nonce: txPayload.nonce,
    });

    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u === `https://${domain}/.well-known/jwks.json`) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (u === `https://${domain}/oauth/token`) {
        return new Response(
          JSON.stringify({
            access_token: "access-token-test",
            id_token: validIdToken,
            token_type: "Bearer",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (u === `https://${domain}/userinfo`) {
        return new Response(
          JSON.stringify({
            sub: "google-oauth2|admin-1",
            email: "admin@shipmap.dev",
            email_verified: true,
            name: "Admin User",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    const validCbRes = await callbackRoute.GET(
      new NextRequest(
        `https://shipmap.test/api/auth/callback?code=auth-code-2&state=${encodeURIComponent(
          txPayload.state
        )}`,
        {
          headers: {
            cookie: makeCookieHeader({ shipmap_auth0_tx: txJar.shipmap_auth0_tx }),
            "x-forwarded-for": "198.51.100.1",
          },
        }
      )
    );
    assert.equal(validCbRes.status, 302);
    assert.equal(validCbRes.headers.get("location"), "https://shipmap.test/admin");

    const sessionCookies = extractCookiesFromSetCookie(validCbRes);
    assert.ok(sessionCookies.shipmap_auth0_session);
    assert.equal(sessionCookies.shipmap_auth_hint, "1");

    const userRows = await adapter.query("SELECT sub, email, role FROM auth_users WHERE sub = ?", [
      "google-oauth2|admin-1",
    ]);
    assert.equal(userRows.results.length, 1);
    assert.equal(userRows.results[0].role, "admin");

    // 6. GET /api/auth/me authenticated -> 200 with user profile
    setTestCookieJar({ shipmap_auth0_session: sessionCookies.shipmap_auth0_session });
    const meAfter = await meRoute.GET(
      new NextRequest("https://shipmap.test/api/auth/me", {
        headers: {
          cookie: makeCookieHeader({
            shipmap_auth0_session: sessionCookies.shipmap_auth0_session,
          }),
        },
      })
    );
    assert.equal(meAfter.status, 200);
    const meAfterJson = await meAfter.json();
    assert.equal(meAfterJson.authenticated, true);
    assert.equal(meAfterJson.user.sub, "google-oauth2|admin-1");
    assert.equal(meAfterJson.user.role, "admin");

    // Callback with crafted tx.returnTo = "/\\evil.com" must also neutralize redirect to "/"
    const craftedTxToken = await auth0.sealEncryptedCookie(
      {
        state: "crafted-state-123",
        codeVerifier: txPayload.codeVerifier,
        nonce: txPayload.nonce,
        returnTo: "/\\evil.com",
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_TX_COOKIE,
      testSecret
    );
    const craftedCbRes = await callbackRoute.GET(
      new NextRequest(
        "https://shipmap.test/api/auth/callback?code=auth-code-3&state=crafted-state-123",
        {
          headers: {
            cookie: makeCookieHeader({ shipmap_auth0_tx: craftedTxToken }),
            "x-forwarded-for": "198.51.100.1",
          },
        }
      )
    );
    assert.equal(craftedCbRes.status, 302);
    assert.equal(craftedCbRes.headers.get("location"), "https://shipmap.test/");

    // 7. POST /api/auth/logout enforces CSRF and clears cookies
    const badLogout = await logoutRoute.POST(
      new NextRequest("https://shipmap.test/api/auth/logout", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      })
    );
    assert.equal(badLogout.status, 403);

    const okLogout = await logoutRoute.POST(
      new NextRequest("https://shipmap.test/api/auth/logout", {
        method: "POST",
        headers: { origin: "https://shipmap.test" },
      })
    );
    assert.equal(okLogout.status, 200);
    const logoutSetCookie = okLogout.headers.getSetCookie?.() ?? [];
    assert.ok(logoutSetCookie.some((c) => c.startsWith("shipmap_auth0_session=;")));

    adapter.close?.();
    d1.setD1TestAdapter(null);
  });

  test("rate-limit.ts: enforces 20/min auth, 30/min sync, 60/min admin on D1 and in-memory fallback", async () => {
    const testSecret = crypto.randomBytes(32).toString("hex");
    resetEnv({
      AUTH0_DOMAIN: "shipmap-test.us.auth0.com",
      AUTH0_CLIENT_ID: "rl-client-id",
      AUTH0_CLIENT_SECRET: "rl-secret-placeholder",
      AUTH0_SECRET: testSecret,
      AUTH0_BASE_URL: "https://shipmap.test",
      ADMIN_EMAILS: "admin@shipmap.dev",
    });

    const d1 = loadCompiled("lib/d1-client");
    const auth0 = loadCompiled("lib/auth0");
    const loginRoute = loadCompiled("app/api/auth/login/route");
    const syncRoute = loadCompiled("app/api/sync/route");
    const adminCurriculumRoute = loadCompiled("app/api/admin/curriculum/route");
    const { NextRequest } = require("next/server");

    // A. In-memory fallback (D1 unconfigured): Auth 20 req/min per IP
    d1.setD1TestAdapter(null);
    for (let i = 1; i <= 20; i++) {
      const res = await loginRoute.GET(
        new NextRequest("https://shipmap.test/api/auth/login", {
          headers: { "x-forwarded-for": "198.51.100.77" },
        })
      );
      assert.notEqual(res.status, 429, `Auth request ${i} should not be rate-limited`);
      assert.ok(res.headers.get("x-ratelimit-remaining") !== null);
    }
    const authBlockedMem = await loginRoute.GET(
      new NextRequest("https://shipmap.test/api/auth/login", {
        headers: { "x-forwarded-for": "198.51.100.77" },
      })
    );
    assert.equal(authBlockedMem.status, 429);
    assert.equal(authBlockedMem.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(authBlockedMem.headers.get("retry-after")) >= 1);

    // B. D1-backed rate_limits table: Auth (20/min), Sync (30/min), Admin (60/min)
    const adapter = await d1.createSqliteD1Adapter(":memory:");
    await applySchemaToAdapter(adapter);
    await seedMinimalCurriculum(adapter);
    d1.setD1TestAdapter(adapter);

    // Auth 20/min on D1 with fresh IP
    for (let i = 1; i <= 20; i++) {
      const res = await loginRoute.GET(
        new NextRequest("https://shipmap.test/api/auth/login", {
          headers: { "x-forwarded-for": "198.51.100.88" },
        })
      );
      assert.notEqual(res.status, 429);
    }
    const authBlockedD1 = await loginRoute.GET(
      new NextRequest("https://shipmap.test/api/auth/login", {
        headers: { "x-forwarded-for": "198.51.100.88" },
      })
    );
    assert.equal(authBlockedD1.status, 429);
    assert.equal(authBlockedD1.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(authBlockedD1.headers.get("retry-after")) >= 1);

    const rlRows = await adapter.query("SELECT bucket_key, count FROM rate_limits");
    assert.ok(rlRows.results.length >= 1, "rate_limits table should persist D1 rate limit buckets");

    // Sync 30/min on D1
    const syncToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|sync-rl",
        email: "learner@shipmap.dev",
        emailVerified: true,
        name: "Sync Learner",
        roles: ["learner"],
        role: "learner",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: syncToken });
    for (let i = 1; i <= 30; i++) {
      const res = await syncRoute.POST(
        new NextRequest("https://shipmap.test/api/sync", {
          method: "POST",
          headers: {
            origin: "https://shipmap.test",
            "content-type": "application/json",
            cookie: makeCookieHeader({ shipmap_auth0_session: syncToken }),
          },
          body: JSON.stringify({ workspaces: [], snapshots: [], notes: [], fsrsCards: [] }),
        })
      );
      assert.equal(res.status, 200, `Sync request ${i} expected 200, got ${res.status}`);
    }
    const syncBlocked = await syncRoute.POST(
      new NextRequest("https://shipmap.test/api/sync", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: makeCookieHeader({ shipmap_auth0_session: syncToken }),
        },
        body: JSON.stringify({ workspaces: [], snapshots: [], notes: [], fsrsCards: [] }),
      })
    );
    assert.equal(syncBlocked.status, 429);
    assert.equal(syncBlocked.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(syncBlocked.headers.get("retry-after")) >= 1);

    // Admin 60/min on D1
    const adminToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|admin-rl",
        email: "admin@shipmap.dev",
        emailVerified: true,
        name: "Admin RL",
        roles: ["admin"],
        role: "admin",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: adminToken });
    for (let i = 1; i <= 60; i++) {
      const res = await adminCurriculumRoute.GET(
        new NextRequest("https://shipmap.test/api/admin/curriculum", {
          headers: {
            cookie: makeCookieHeader({ shipmap_auth0_session: adminToken }),
          },
        })
      );
      assert.equal(res.status, 200, `Admin request ${i} expected 200, got ${res.status}`);
    }
    const adminBlocked = await adminCurriculumRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        headers: {
          cookie: makeCookieHeader({ shipmap_auth0_session: adminToken }),
        },
      })
    );
    assert.equal(adminBlocked.status, 429);
    assert.equal(adminBlocked.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(adminBlocked.headers.get("retry-after")) >= 1);

    adapter.close?.();
    d1.setD1TestAdapter(null);
  });

  test("/api/sync: LWW conflict resolution, project notes, snapshot idempotency & export", async () => {
    const testSecret = crypto.randomBytes(32).toString("hex");
    resetEnv({
      AUTH0_DOMAIN: "shipmap-test.us.auth0.com",
      AUTH0_CLIENT_ID: "sync-client-id",
      AUTH0_CLIENT_SECRET: "sync-secret-placeholder",
      AUTH0_SECRET: testSecret,
      AUTH0_BASE_URL: "https://shipmap.test",
    });

    const d1 = loadCompiled("lib/d1-client");
    const auth0 = loadCompiled("lib/auth0");
    const syncRoute = loadCompiled("app/api/sync/route");
    const { NextRequest } = require("next/server");

    const adapter = await d1.createSqliteD1Adapter(":memory:");
    await applySchemaToAdapter(adapter);
    d1.setD1TestAdapter(adapter);

    const sub = "google-oauth2|sync-user-1";
    const token = await auth0.sealEncryptedCookie(
      {
        sub,
        email: "sync@shipmap.dev",
        emailVerified: true,
        name: "Sync User",
        roles: ["learner"],
        role: "learner",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );

    // Unauthenticated rejected 401
    clearTestCookieJar();
    const unauthRes = await syncRoute.POST(
      new NextRequest("https://shipmap.test/api/sync", {
        method: "POST",
        headers: { origin: "https://shipmap.test", "content-type": "application/json" },
        body: JSON.stringify({ workspaces: [], snapshots: [], notes: [], fsrsCards: [] }),
      })
    );
    assert.equal(unauthRes.status, 401);

    // Seed cloud rows at t = 2000
    await adapter.execute(
      `INSERT INTO auth_users (sub, email, name, picture, role, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [sub, "sync@shipmap.dev", "Sync User", null, "learner", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"]
    );
    await adapter.execute(
      `INSERT INTO user_workspaces (user_sub, exercise_id, files_json, active_file_path, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        sub,
        "cli-http-task-runner/01-atomic-task-store",
        JSON.stringify({ "starter/task_store.py": "# server newer v2" }),
        "starter/task_store.py",
        2000,
      ]
    );
    await adapter.execute(
      `INSERT INTO user_notes (user_sub, exercise_id, project_id, markdown, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [sub, "__project__:cli-http-task-runner", "cli-http-task-runner", "old project note", 2000]
    );
    await adapter.execute(
      `INSERT INTO user_fsrs_cards (user_sub, quiz_item_id, concept_id, state, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, last_rating, last_review_at, due_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sub, "quiz-keep-server", "atomic-file-writes", "review", 3.5, 4.2, 1, 4, 2, 0, 3, 1900, 5000, 2000]
    );

    setTestCookieJar({ shipmap_auth0_session: token });
    const cookieHeader = makeCookieHeader({ shipmap_auth0_session: token });

    // Oversized payload > 256 KB -> 413
    const hugeBody = JSON.stringify({
      workspaces: [
        {
          exerciseId: "cli-http-task-runner/01-atomic-task-store",
          files: { "starter/big.py": "x".repeat(270_000) },
          activeFilePath: "starter/big.py",
          updatedAt: 5000,
        },
      ],
      snapshots: [],
      notes: [],
      fsrsCards: [],
    });
    const oversizeRes = await syncRoute.POST(
      new NextRequest("https://shipmap.test/api/sync", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: hugeBody,
      })
    );
    assert.equal(oversizeRes.status, 413);

    // Push mixed older + newer records + project note + snapshot
    const syncPayload = {
      workspaces: [
        {
          exerciseId: "cli-http-task-runner/01-atomic-task-store",
          files: { "starter/task_store.py": "# stale client v1" },
          activeFilePath: "starter/task_store.py",
          updatedAt: 1000, // older than server 2000 -> server wins
        },
      ],
      snapshots: [
        {
          exerciseId: "cli-http-task-runner/01-atomic-task-store",
          name: "Checkpoint A",
          files: { "starter/task_store.py": "# checkpoint" },
          createdAt: 1500,
        },
      ],
      notes: [
        {
          exerciseId: "__project__:cli-http-task-runner",
          projectId: "cli-http-task-runner",
          markdown: "updated project note v3",
          updatedAt: 3000, // newer than server 2000 -> client wins
        },
      ],
      fsrsCards: [
        {
          quizItemId: "quiz-keep-server",
          conceptId: "atomic-file-writes",
          state: "learning",
          stability: 0.4,
          difficulty: 6.0,
          elapsedDays: 0,
          scheduledDays: 1,
          reps: 1,
          lapses: 1,
          lastReviewAt: 900,
          dueAt: 1200,
          updatedAt: 1000, // older -> server wins
        },
        {
          quizItemId: "quiz-client-newer",
          conceptId: "atomic-file-writes",
          state: "review",
          stability: 4.1,
          difficulty: 3.9,
          elapsedDays: 2,
          scheduledDays: 6,
          reps: 3,
          lapses: 0,
          lastReviewAt: 2900,
          dueAt: 9000,
          updatedAt: 3000, // new card -> client written
        },
      ],
    };

    const syncRes = await syncRoute.POST(
      new NextRequest("https://shipmap.test/api/sync", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify(syncPayload),
      })
    );
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.ok, true);
    assert.ok(syncData.conflicts >= 2);

    // Server workspace preserved
    const ws = syncData.workspaces.find(
      (w) => w.exerciseId === "cli-http-task-runner/01-atomic-task-store"
    );
    assert.equal(ws.updatedAt, 2000);
    assert.equal(ws.files["starter/task_store.py"], "# server newer v2");

    // Client newer project note applied
    const note = syncData.notes.find(
      (n) => n.exerciseId === "__project__:cli-http-task-runner"
    );
    assert.equal(note.updatedAt, 3000);
    assert.equal(note.markdown, "updated project note v3");

    // FSRS LWW: server card preserved, new client card inserted
    const keepCard = syncData.fsrsCards.find((c) => c.quizItemId === "quiz-keep-server");
    assert.equal(keepCard.updatedAt, 2000);
    assert.equal(keepCard.stability, 3.5);
    const newCard = syncData.fsrsCards.find((c) => c.quizItemId === "quiz-client-newer");
    assert.equal(newCard.updatedAt, 3000);
    assert.equal(newCard.reps, 3);

    // Re-pushing the same snapshot is idempotent (no duplicate snapshot rows)
    const syncRes2 = await syncRoute.POST(
      new NextRequest("https://shipmap.test/api/sync", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          workspaces: [],
          snapshots: syncPayload.snapshots,
          notes: [],
          fsrsCards: [],
        }),
      })
    );
    assert.equal(syncRes2.status, 200);
    const syncData2 = await syncRes2.json();
    assert.equal(syncData2.snapshots.length, 1);

    // GET /api/sync exports full cloud JSON
    const exportRes = await syncRoute.GET(
      new NextRequest("https://shipmap.test/api/sync", {
        headers: { cookie: cookieHeader },
      })
    );
    assert.equal(exportRes.status, 200);
    const exportJson = await exportRes.json();
    assert.equal(exportJson.schema_version, 2);
    assert.equal(exportJson.workspaces.length, 1);
    assert.equal(exportJson.notes.length, 1);
    assert.equal(exportJson.fsrs_cards.length, 2);

    adapter.close?.();
    d1.setD1TestAdapter(null);
  });

  test("/api/admin/curriculum, validate & export: RBAC, DAG cycle rejection, referential DELETE 409 & backup", async () => {
    const testSecret = crypto.randomBytes(32).toString("hex");
    resetEnv({
      AUTH0_DOMAIN: "shipmap-test.us.auth0.com",
      AUTH0_CLIENT_ID: "admin-client-id",
      AUTH0_CLIENT_SECRET: "admin-secret-placeholder",
      AUTH0_SECRET: testSecret,
      AUTH0_BASE_URL: "https://shipmap.test",
      ADMIN_EMAILS: "admin@shipmap.dev",
    });

    const d1 = loadCompiled("lib/d1-client");
    const auth0 = loadCompiled("lib/auth0");
    const curriculumRoute = loadCompiled("app/api/admin/curriculum/route");
    const validateRoute = loadCompiled("app/api/admin/validate/route");
    const exportRoute = loadCompiled("app/api/admin/export/route");
    const { NextRequest } = require("next/server");

    const adapter = await d1.createSqliteD1Adapter(":memory:");
    await applySchemaToAdapter(adapter);
    await seedMinimalCurriculum(adapter);
    d1.setD1TestAdapter(adapter);

    // 1. Unauthenticated -> 401
    clearTestCookieJar();
    const unauthGet = await curriculumRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/curriculum")
    );
    assert.equal(unauthGet.status, 401);

    // 2. Non-admin learner -> 403
    const learnerToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|non-admin",
        email: "learner@shipmap.dev",
        emailVerified: true,
        name: "Learner",
        roles: ["learner"],
        role: "learner",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: learnerToken });
    const learnerGet = await curriculumRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        headers: { cookie: makeCookieHeader({ shipmap_auth0_session: learnerToken }) },
      })
    );
    assert.equal(learnerGet.status, 403);

    // 3. Authenticated Admin
    const adminToken = await auth0.sealEncryptedCookie(
      {
        sub: "google-oauth2|admin-cms",
        email: "admin@shipmap.dev",
        emailVerified: true,
        name: "Admin CMS",
        roles: ["admin"],
        role: "admin",
        iat: Date.now(),
        exp: Date.now() + 60_000,
      },
      auth0.AUTH0_SESSION_COOKIE,
      testSecret
    );
    setTestCookieJar({ shipmap_auth0_session: adminToken });
    const adminCookie = makeCookieHeader({ shipmap_auth0_session: adminToken });

    // GET /api/admin/curriculum returns D1 rows
    const adminGet = await curriculumRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        headers: { cookie: adminCookie },
      })
    );
    assert.equal(adminGet.status, 200);
    const adminGetJson = await adminGet.json();
    assert.equal(adminGetJson.source, "d1");
    assert.equal(adminGetJson.tracks.length, 2);

    // 4. Reject Project DAG cycle (cli-http-task-runner builds_on sql-expense-ledger which builds_on cli-http-task-runner)
    const cycleProjRes = await curriculumRoute.PUT(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "PUT",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "project",
          data: {
            id: "cli-http-task-runner",
            track_id: "00-foundation",
            title: "CLI Task Runner",
            difficulty: "foundation",
            stage: "beginner",
            estimated_hours: 6,
            runtime_tier: "wasm",
            stack: ["Python 3.11+"],
            builds_on: ["sql-expense-ledger"],
            first_pass: "Build an atomic JSON task store with CLI status transitions.",
            final_capstone: "Combine the atomic store and resilient HTTP client into a dispatch command.",
            read_and_investigate: [
              {
                repo: "encode/httpx",
                url: "https://github.com/encode/httpx",
                target_paths: ["httpx/_exceptions.py"],
                focus_question: "How does httpx distinguish transport errors from HTTP status errors?",
              },
            ],
            overview_md: "# CLI Task Runner\n\nOverview.",
            plain_english_summary: "A command-line tool that saves tasks safely without losing data.",
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.ok([400, 409].includes(cycleProjRes.status), `Expected 400/409 on project DAG cycle, got ${cycleProjRes.status}`);

    // 5. Reject Track DAG cycle (00-foundation builds_on_tracks 01-core-sde)
    const cycleTrackRes = await curriculumRoute.PUT(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "PUT",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "track",
          data: {
            id: "00-foundation",
            number: "00",
            title: "Shared Engineering Foundation",
            tagline: "Core software craftsmanship across CLI reliability and relational modeling.",
            status: "active",
            core_focus: ["Atomic persistence"],
            primary_stack: ["Python"],
            builds_on_tracks: ["01-core-sde"],
            planned_projects: [],
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.ok([400, 409].includes(cycleTrackRes.status), `Expected 400/409 on track DAG cycle, got ${cycleTrackRes.status}`);

    // 5b. Malformed nested elements in project/concept payloads return 400 (never 500)
    const malformedProjRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "project",
          data: {
            id: "malformed-nested-proj",
            track_id: "00-foundation",
            title: "Malformed Nested Project",
            difficulty: "foundation",
            stage: "beginner",
            estimated_hours: 4,
            runtime_tier: "wasm",
            stack: ["Python"],
            builds_on: [],
            first_pass: "Build an atomic JSON task store with CLI status transitions.",
            final_capstone: "Combine the atomic store and resilient HTTP client into a dispatch command.",
            read_and_investigate: [null, { repo: 123 }],
            overview_md: "# Overview",
            plain_english_summary: "A sample project summary that satisfies the minimum character length.",
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(malformedProjRes.status, 400);

    const malformedConceptRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "concept",
          data: {
            id: "malformed-nested-concept",
            title: "Malformed Nested Concept",
            license: "CC-BY-4.0",
            definition: "A detailed definition that exceeds the forty character minimum length requirement.",
            tags: ["testing"],
            sources: [null, { source_id: 123 }],
            quiz: [],
          },
        }),
      })
    );
    assert.equal(malformedConceptRes.status, 400);

    // 5c. PUT downgrading an active track with existing projects to metadata_only returns 409
    const downgradeTrackRes = await curriculumRoute.PUT(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "PUT",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "track",
          data: {
            id: "00-foundation",
            number: "00",
            title: "Shared Engineering Foundation",
            tagline: "Core software craftsmanship across CLI reliability and relational modeling.",
            status: "metadata_only",
            core_focus: ["Atomic persistence"],
            primary_stack: ["Python"],
            builds_on_tracks: [],
            planned_projects: [
              {
                title: "Planned replacement project",
                summary: "A planned project summary that satisfies the minimum character length.",
                runtime_tier: "wasm",
              },
            ],
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(downgradeTrackRes.status, 409);

    // 6. Reject DELETE of referenced entities with 409 Conflict
    for (const [entity, id] of [
      ["source", "ddia-kleppmann"],
      ["concept", "atomic-file-writes"],
      ["track", "00-foundation"],
      ["project", "cli-http-task-runner"],
    ]) {
      const delRefRes = await curriculumRoute.DELETE(
        new NextRequest(
          `https://shipmap.test/api/admin/curriculum?entity=${entity}&id=${encodeURIComponent(id)}`,
          {
            method: "DELETE",
            headers: {
              origin: "https://shipmap.test",
              cookie: adminCookie,
            },
          }
        )
      );
      assert.equal(
        delRefRes.status,
        409,
        `Deleting referenced ${entity} '${id}' must return 409, got ${delRefRes.status}`
      );
    }

    // 7. Create & delete unreferenced source succeeds, duplicate POST returns 409
    const newSourcePayload = {
      entity: "source",
      data: {
        id: "rfc-9110-http",
        type: "rfc",
        title: "HTTP Semantics (RFC 9110)",
        authors: ["R. Fielding", "M. Nottingham", "J. Reschke"],
        year: 2022,
        url: "https://www.rfc-editor.org/rfc/rfc9110",
      },
    };
    const createSrcRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify(newSourcePayload),
      })
    );
    assert.ok([200, 201].includes(createSrcRes.status));

    const dupSrcRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify(newSourcePayload),
      })
    );
    assert.equal(dupSrcRes.status, 409);

    const delUnusedRes = await curriculumRoute.DELETE(
      new NextRequest(
        "https://shipmap.test/api/admin/curriculum?entity=source&id=rfc-9110-http",
        {
          method: "DELETE",
          headers: { origin: "https://shipmap.test", cookie: adminCookie },
        }
      )
    );
    assert.equal(delUnusedRes.status, 200);

    // 8. POST /api/admin/validate and GET /api/admin/export
    const valRes = await validateRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/validate", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({}),
      })
    );
    assert.equal(valRes.status, 200);
    const valJson = await valRes.json();
    assert.equal(typeof valJson.valid, "boolean");
    assert.ok(Array.isArray(valJson.errors));

    const expJsonRes = await exportRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/export?format=json", {
        headers: { cookie: adminCookie },
      })
    );
    assert.equal(expJsonRes.status, 200);
    assert.ok((expJsonRes.headers.get("content-disposition") ?? "").includes("attachment"));

    const expSqlRes = await exportRoute.GET(
      new NextRequest("https://shipmap.test/api/admin/export?format=sql", {
        headers: { cookie: adminCookie },
      })
    );
    assert.equal(expSqlRes.status, 200);
    const sqlBody = await expSqlRes.text();
    assert.ok(sqlBody.includes("INSERT INTO"));

    // 9. Batch C LaymanStep[] & plain_english_summary validation + round-trip
    const makeQuiz = (prefix) => [
      {
        id: `${prefix}-q1`,
        question: "Why should a configuration loader validate inputs at startup?",
        expected_answer: "Fail fast before accepting traffic so broken deploys are caught immediately.",
        explanation: "Startup checks catch missing secrets before requests fail in production.",
        common_misconception: "Reading env vars lazily inside request handlers is safer.",
      },
      {
        id: `${prefix}-q2`,
        question: "What happens when a required secret environment variable is omitted?",
        expected_answer: "The process raises a clear configuration error and exits non-zero.",
        explanation: "Explicit startup errors point operators to the exact missing variable.",
        common_misconception: "Falling back to an empty string secret works safely in production.",
      },
      {
        id: `${prefix}-q3`,
        question: "Why redact secret values before emitting startup configuration logs?",
        expected_answer: "Log aggregators are broadly readable and must never store plaintext credentials.",
        explanation: "Masked summaries verify presence without exposing credentials in logs.",
        common_misconception: "Internal logs do not require secret redaction.",
      },
    ];

    // 9a. Concept missing analogy -> 400
    const noAnalogyConceptRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "concept",
          data: {
            id: "no-analogy-concept",
            title: "No Analogy Concept",
            license: "CC-BY-4.0",
            definition: "A detailed concept definition exceeding the forty character minimum requirement.",
            layman_steps: [
              { title: "Step one title", explanation: "First plain English explanation meeting twenty chars." },
              { title: "Step two title", explanation: "Second plain English explanation meeting twenty chars." },
              { title: "Step three title", explanation: "Third plain English explanation meeting twenty chars." },
            ],
            tags: ["config"],
            sources: [{ source_id: "ddia-kleppmann", section: "Chapter 1" }],
            quiz: makeQuiz("no-analogy"),
          },
        }),
      })
    );
    assert.equal(noAnalogyConceptRes.status, 400);

    // 9b. Valid Concept with 3 LaymanSteps + analogy -> 201 and round-trips cleanly
    for (const cid of ["batch-c-concept-a", "batch-c-concept-b"]) {
      const cRes = await curriculumRoute.POST(
        new NextRequest("https://shipmap.test/api/admin/curriculum", {
          method: "POST",
          headers: {
            origin: "https://shipmap.test",
            "content-type": "application/json",
            cookie: adminCookie,
          },
          body: JSON.stringify({
            entity: "concept",
            data: {
              id: cid,
              title: `Concept ${cid}`,
              license: "CC-BY-4.0",
              definition: "A detailed concept definition exceeding the forty character minimum requirement.",
              layman_steps: [
                {
                  title: "Check required inputs early",
                  explanation: "Read and verify all required settings before starting background workers.",
                  analogy: "Like checking your passport and ticket before boarding an airplane.",
                },
                {
                  title: "Mask sensitive credentials",
                  explanation: "Replace secret tokens with placeholders before printing status summaries.",
                  analogy: "   ",
                },
                {
                  title: "Stop immediately on errors",
                  explanation: "Exit with a clear message if any required setting is missing or invalid.",
                },
              ],
              tags: ["config"],
              sources: [{ source_id: "ddia-kleppmann", section: "Chapter 1" }],
              quiz: makeQuiz(cid),
            },
          }),
        })
      );
      assert.equal(cRes.status, 201, `Expected 201 creating ${cid}, got ${cRes.status}`);
      const cJson = await cRes.json();
      const savedConcept = cJson.concepts.find((c) => c.id === cid);
      assert.ok(savedConcept);
      assert.equal(savedConcept.layman_steps.length, 3);
      assert.equal(
        savedConcept.layman_steps[0].analogy,
        "Like checking your passport and ticket before boarding an airplane."
      );
      assert.equal("analogy" in savedConcept.layman_steps[1], false);
    }

    // 9c. Exercise PUT with blank analogy normalizes to undefined (omitted)
    const exUpdateRes = await curriculumRoute.PUT(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "PUT",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "exercise",
          data: {
            id: "cli-http-task-runner/01-atomic-task-store",
            project_id: "cli-http-task-runner",
            slug: "01-atomic-task-store",
            title: "Atomic JSON Task Store",
            order: 1,
            stage: "beginner",
            estimated_minutes: 45,
            runtime_tier: "wasm",
            concepts: ["atomic-file-writes", "batch-c-concept-a", "batch-c-concept-b"],
            try_first: ["Run pytest to inspect starter behavior."],
            scope_guardrails: ["Do not use external databases."],
            verification_spec: {
              mode: "unit_tests",
              command: "pytest tests/test_task_store.py -v",
              rubric: ["Atomic save leaves zero temp files."],
            },
            starter_file_contents: [{ path: "task_store.py", content: "def save_tasks():\n    pass\n" }],
            test_file_contents: [{ path: "test_task_store.py", content: "def test_ok():\n    assert True\n" }],
            prompt_md: "# Atomic Task Store\n\nImplement atomic save.",
            layman_steps: [
              {
                title: "Write to a temporary file",
                explanation: "Create a sibling temporary file in the same directory as the target.",
                analogy: "   ",
              },
              {
                title: "Flush bytes to disk",
                explanation: "Ensure the operating system writes buffered contents before renaming.",
              },
              {
                title: "Swap the file atomically",
                explanation: "Call os.replace so readers only ever see complete file versions.",
              },
            ],
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(exUpdateRes.status, 200);
    const exUpdateJson = await exUpdateRes.json();
    const updatedEx = exUpdateJson.exercises.find(
      (e) => e.id === "cli-http-task-runner/01-atomic-task-store"
    );
    assert.equal(updatedEx.layman_steps.length, 3);
    assert.equal("analogy" in updatedEx.layman_steps[0], false);

    // 9d. Project short plain_english_summary (< 25 chars) rejected with 400
    const shortSummaryProjRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "project",
          data: {
            id: "short-summary-proj",
            track_id: "01-core-sde",
            title: "Short Summary Project",
            difficulty: "foundation",
            stage: "beginner",
            estimated_hours: 3,
            runtime_tier: "wasm",
            stack: ["Python"],
            builds_on: [],
            plain_english_summary: "Too short summary.",
            first_pass: "Build a minimal cache module with clear tests.",
            final_capstone: "Add snapshot persistence and eviction telemetry.",
            read_and_investigate: [
              {
                repo: "tkem/cachetools",
                url: "https://github.com/tkem/cachetools",
                target_paths: ["src/cachetools/__init__.py"],
                focus_question: "How does cachetools separate eviction policy from TTL checks?",
              },
            ],
            overview_md: "# Overview\n\nShort summary test.",
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(shortSummaryProjRes.status, 400);

    // 9e. Project DAG stage monotonicity: beginner cannot builds_on intermediate -> 400
    const interProjRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "project",
          data: {
            id: "rate-limiter-demo",
            track_id: "01-core-sde",
            title: "Rate Limiter Demo",
            difficulty: "intermediate",
            stage: "intermediate",
            estimated_hours: 6,
            runtime_tier: "wasm",
            stack: ["Python"],
            builds_on: [],
            plain_english_summary: "An intermediate rate limiter that controls how fast requests can arrive.",
            first_pass: "Build a token bucket limiter with injectable clock.",
            final_capstone: "Combine sliding window and circuit breaker rules.",
            read_and_investigate: [
              {
                repo: "tkem/cachetools",
                url: "https://github.com/tkem/cachetools",
                target_paths: ["src/cachetools/__init__.py"],
                focus_question: "How does cachetools track monotonic time without drift?",
              },
            ],
            overview_md: "# Overview\n\nRate limiter.",
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(interProjRes.status, 201);

    const monoViolationRes = await curriculumRoute.POST(
      new NextRequest("https://shipmap.test/api/admin/curriculum", {
        method: "POST",
        headers: {
          origin: "https://shipmap.test",
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          entity: "project",
          data: {
            id: "bad-beginner-dep",
            track_id: "01-core-sde",
            title: "Bad Beginner Dependency",
            difficulty: "foundation",
            stage: "beginner",
            estimated_hours: 3,
            runtime_tier: "wasm",
            stack: ["Python"],
            builds_on: ["rate-limiter-demo"],
            plain_english_summary: "A beginner project that improperly depends on an intermediate project.",
            first_pass: "Build a minimal cache module with clear tests.",
            final_capstone: "Add snapshot persistence and eviction telemetry.",
            read_and_investigate: [
              {
                repo: "tkem/cachetools",
                url: "https://github.com/tkem/cachetools",
                target_paths: ["src/cachetools/__init__.py"],
                focus_question: "How does cachetools separate eviction policy from TTL checks?",
              },
            ],
            overview_md: "# Overview\n\nBad dependency.",
            license: "CC-BY-4.0",
          },
        }),
      })
    );
    assert.equal(monoViolationRes.status, 400);

    adapter.close?.();
    d1.setD1TestAdapter(null);
  });
});
