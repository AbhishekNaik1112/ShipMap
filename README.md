<p align="center">
  <a href="https://shipmap-theta.vercel.app">
    <img src="./apps/web/src/app/icon.svg" alt="ShipMap logo" width="88" height="88" />
  </a>
</p>

<h1 align="center">ShipMap</h1>

<p align="center">
  Open-source, project-driven engineering roadmap platform and in-browser WASM workbench for applied software and AI engineering.
</p>

<p align="center">
  <a href="https://shipmap-theta.vercel.app"><strong>Live Production</strong></a> ·
  <a href="./PRODUCT.md"><code>PRODUCT.md</code></a> ·
  <a href="./DESIGN.md"><code>DESIGN.md</code></a> ·
  <a href="./PLAN.md"><code>PLAN.md</code></a> ·
  <a href="./CONTRIBUTING.md"><code>CONTRIBUTING.md</code></a>
</p>

> **AI does not teach on ShipMap.**
> ShipMap is a structured roadmap of progressive engineering projects, atomic exercises, crisp concepts, and vetted human-authored sources (books, RFCs, official docs, peer-reviewed papers, and real open-source codebases)—never an AI chatbot tutor or video course.

## Scope

- **Applied Software & AI Tracks (`00`–`09`):** Shared Engineering Foundation, Core SDE/SWE, Frontend, Backend, Fullstack, Gen AI Engineering, AI-First Coding, Benchmark & Evaluation Engineering, QA/SDET, and DevOps/SRE.
- **Explicitly Excluded:** Low-level OS kernels, device drivers, bare-metal firmware, x86/ARM assembly, and compiler backend codegen.

## What's Shipped

### Phase 1 — Curriculum Schema, Explorer & Pure Docs
- **Open-Source Curriculum (`content/`):** 10 tracks (`00`–`09`) with 7 active seed projects, 21 exercises (starter files + test suites), 24 concepts with 3-question diagnostic quizzes, and 34 vetted human-authored sources.
- **Validation & Deterministic Exports:** Pydantic v2 schema/DAG validator (`scripts/validate_content.py`) and deterministic `shipmap-markdown.zip` / `shipmap-obsidian.zip` exporter (`[[wikilinks]]` included).
- **ShipMap Explorer (`/`):** Interactive Track Selector, `⌘K` command search, React Flow dependency DAG + high-density Curriculum Table toggle, and selectable Exercise Preview (`R2 Composed` register).
- **Project Overviews (`/tracks/[track]/[project]`):** `Builds On`, `First Pass`, `Exercise Sequence`, `Final Capstone`, `Read & Investigate` real codebase prompts, and ZIP downloads.
- **Pure Docs (`/docs/*`):** Zero-JS-required documentation mode (`R1 Utility` register) with native `<details>` quiz reveals, Newsreader serif reading toggle, and `@media print` styles.
- **Anti-Slop & Contrast CI:** W3C DTCG OKLCH tokens compiled to Tailwind CSS v4, automated WCAG 2.x + APCA contrast checks, `impeccable` SARIF scan, and 4-viewport Playwright verification.

### Phase 2 — Focus Studio & Tier 1 WASM IDE
- **3-Pane Resizable Workbench (`/studio` & `/studio/[project]/[exercise]`):** Built with `react-resizable-panels` (`R1 Utility`) with stacked/tabbed mobile fallback (`375px`–`768px`) and `COOP`/`COEP` headers (`same-origin` / `require-corp`) for `SharedArrayBuffer`.
- **Spec, Concepts, Quiz & Notes:** Tabbed left pane linking directly to human sources, interactive diagnostic quizzes, and per-exercise Markdown notes (`⌘⇧N` snippet import from editor + `[[project-slug]]` links).
- **CodeMirror 6 Editor & Snapshots:** Multi-file starter + read-only test viewer, Standard / Vim mode toggle (`@replit/codemirror-vim`), Reset to Starter, and named checkpoint Snapshots with side-by-side `MergeView` diff & 1-click revert.
- **Lazy-Loaded Tier 1 WASM Runtimes & CLI Panel:**
  - **Pyodide** (`pytest` in-browser runner for Python exercises)
  - **PGlite** (real PostgreSQL in WASM console + table inspector for SQL exercises)
  - **WebContainers** (Node/TS test runner with graceful restricted-environment fallback)
  - **Local CLI Panel** (exact `shipmap` commands and verification rubric for `local_cli` tasks)
- **Local-First Persistence & BYO-PDF Drawer:** IndexedDB (`Dexie.js`) persistence for workspaces, snapshots, notes, quizzes, and editor preferences (zero signup required), plus 100% client-side OPFS + `react-pdf` dark-mode BYO-PDF textbook reader.

### Phase 3 — FastAPI Backend, Auth, Guest-to-Account Sync, FSRS Daily Review & Discussions
- **FastAPI Backend (`apps/api/`):** Async SQLAlchemy 2.0 + Alembic 8-table schema (`users`, `user_progress`, `user_workspaces`, `code_snapshots`, `user_notes`, `fsrs_review_cards`, `cli_submissions`, `discussions`) supporting PostgreSQL 16 (`asyncpg`) and zero-config SQLite (`aiosqlite`), `redis>=5.0` with async in-memory fallback, and Argon2id + signed `HttpOnly` `SameSite=Lax` cookie auth (plus config-driven GitHub OAuth hooks, full JSON export, and 1-click cascading account deletion).
- **LWW Sync, Notes & Verification Endpoints:** Last-Write-Wins workspace/progress/FSRS reconciliation, idempotent snapshot sync, Markdown notes with automatic `[[project-slug]]` link extraction & search, 20 runs/min sliding-window Tier 2 sandbox proxy, and HMAC-SHA256 `shipmap-cli` receipt ingestion.
- **Daily Review (`/review`):** SSG spaced-repetition workbench covering all diagnostic concept cards across all 10 tracks with deterministic FSRS-4.5 scheduling (`Space` to reveal answer/misconception, `1`–`4` for Again / Hard / Good / Easy), offline Dexie persistence, and cloud sync when authenticated.
- **Account & Local Data Dialog:** Header dialog displaying Local-First IndexedDB summary + 1-click JSON backup export for guests (with zero network requests when `NEXT_PUBLIC_API_URL` is unset), plus Sign In / Register / LWW Sync / Export / Sign Out / Delete Account when `NEXT_PUBLIC_API_URL` is configured.
- **Studio Discussion Tab:** Per-exercise Q&A threads, spoiler-gated `"Show Your Implementation"` showcase toggle, and upvotes persisted locally in Dexie or synced to `/api/v1` when signed in.

### Phase 4 — Tier 3 `shipmap-cli`, Full 10-Track Curriculum & Community Workflow
- **All 10 Tracks Active (`00`–`09`):** Expanded from 4 seed tracks to all 10 active tracks covering Core SDE, Frontend, Backend, Fullstack, Gen AI, AI-First Coding, Benchmark/Eval Engineering, QA/SDET, and DevOps/SRE—each backed by 3-item diagnostic quizzes and vetted human-authored sources (`content/sources/books.yaml`).
- **Tier 3 Local CLI (`packages/cli/` — `shipmap-cli`):** Installable Python CLI (`shipmap list`, `shipmap init`, `shipmap test`/`verify`, `shipmap submit`) supporting `pytest`, `node --test`, Docker, Playwright, k6, and local LLM eval harnesses with deterministic `test_suite_hash` tamper checks and HMAC-SHA256 signed receipt verification against `/api/v1/cli/verify`.
- **Community Contribution Workflow:** Added [`CONTRIBUTING.md`](./CONTRIBUTING.md), PR checklist (`.github/PULL_REQUEST_TEMPLATE.md`), and Curriculum Proposal issue form (`.github/ISSUE_TEMPLATE/curriculum-proposal.yml`) enforcing the 4-tier schema, source vetting, and CI verification gates.

### Batches A, B & C — Brand Identity, Cloudflare D1 CMS, Auth0 & Stage-Wise Beginner-Friendly Curriculum
- **Stage-Wise Learning Path (`1. Beginner` -> `2. Intermediate` -> `3. Advanced`):** Expanded ShipMap to **10 active tracks, 22 projects, 66 exercises, 69 concepts, and 69 vetted human sources**, including 9 dedicated Stage 1 Beginner starter projects (`Start Here`) and Explorer stage filters + DAG/Table stage badges.
- **Plain English Step-by-Step Explanations:** Added structured `plain_english_summary` and `layman_steps` (`title`, `explanation`, everyday `analogy`) surfaced in the Focus Studio `Plain English` tab (first tab in `LeftSpecPane`, with `Task` open by default) and zero-JS Pure Docs (`/docs/*`).
- **Cloudflare D1 + Auth0 Google Login + `/admin` CMS:** Added 12-table Cloudflare D1 curriculum/user/progress storage (`infra/d1/migrations/0001_shipmap_schema.sql`, `scripts/sync_d1_content.py`), Auth0 OIDC sign-in with signed `HttpOnly` sessions, rate-limited `/admin` CMS endpoints, and SEO/AEO `/llms.txt` index.
- **100% DB-Only Frontend + Multi-Layer Stampede Cache:** All 9 public routes and `RootLayout` read exclusively from Cloudflare D1 (or `SHIPMAP_SQLITE_PATH` for local/CI builds) via `curriculum-service.ts` + `curriculum-cache.ts` (singleflight stampede coalescing, Stale-While-Revalidate, lightweight DB watermark freshness check, stale-if-error backoff, instant `/admin` ISR invalidation, and `/api/curriculum/health`).

## Repository Structure

```text
apps/web/       Next.js 15 App Router frontend (Explorer, Project Overview, Pure Docs, Daily Review, Focus Studio, Admin CMS)
apps/api/       FastAPI + Alembic backend (Auth, LWW Sync, Notes, FSRS-4.5, Sandbox Proxy, CLI Verify, Discussions)
packages/cli/   shipmap-cli Tier 3 local verification runner & signed receipt client
content/        CC BY 4.0 tracks (10 active), projects (22), exercises (66), concepts (69), and sources (69)
infra/d1/       Cloudflare D1 SQL migrations
tokens/         W3C DTCG OKLCH design tokens (primitives, light, dark)
scripts/        Token compiler, contrast checker, Pydantic content validator, ZIP exporter, D1 sync, Playwright audit
tests/          Python unit, content, studio, D1 sync, FastAPI API, CLI, and Playwright browser suites
```

## Quickstart & Verification

### 1. Run Frontend Locally (`apps/web/`)

The Next.js frontend is 100% database-driven. For local development without remote Cloudflare D1 credentials, seed `dist/shipmap_local.db` once and set `SHIPMAP_SQLITE_PATH`:

```powershell
python scripts/sync_d1_content.py --generate-sql dist/shipmap_seed.sql
python -c "import sqlite3; from pathlib import Path; c=sqlite3.connect('dist/shipmap_local.db'); c.executescript(Path('infra/d1/migrations/0001_shipmap_schema.sql').read_text()); c.executescript(Path('dist/shipmap_seed.sql').read_text())"
$env:SHIPMAP_SQLITE_PATH = "$PWD\dist\shipmap_local.db"
npm --prefix apps/web ci
npm --prefix apps/web run dev
```

Inspect live DB source, entity counts, and cache telemetry at `GET /api/curriculum/health`. When `NEXT_PUBLIC_API_URL` is unset, learner state runs 100% locally in IndexedDB with zero backend requests (or configure Auth0 + Cloudflare D1 env vars to enable Google Login and `/admin` CMS).

### 2. Run FastAPI Backend Locally (`apps/api/`)

```powershell
pip install -e "apps/api[test]"
alembic -c apps/api/alembic.ini upgrade head
uvicorn app.main:app --app-dir apps/api --reload --port 8000
```

By default, `apps/api` uses zero-config SQLite (`sqlite+aiosqlite:///./shipmap_dev.db`) and an in-memory cache/rate-limiter when `DATABASE_URL` and `REDIS_URL` are unset. Set `DATABASE_URL`, `REDIS_URL`, `SECRET_KEY`, `CLI_RECEIPT_SECRET` (or `CLI_SIGNING_SECRET`), `SANDBOX_URL`, and `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` via environment variables for production PostgreSQL/Redis, sandbox proxying, and GitHub OAuth.

### 3. Run Tier 3 `shipmap-cli` Locally (`packages/cli/`)

```powershell
pip install -e "packages/cli[test]"
shipmap list
shipmap init rate-limiter-circuit-breaker 01-token-bucket-limiter --dir ./.shipmap-work
shipmap verify ./.shipmap-work
shipmap submit ./.shipmap-work --api-url http://127.0.0.1:8000 --dry-run
```

### 4. Design Tokens & Contrast Audit

```powershell
python scripts/build_tokens.py --check
python scripts/contrast_check.py
```

### 5. Curriculum Validation & ZIP Exports

```powershell
python scripts/validate_content.py
python scripts/export_content.py --verify
```

### 6. Web App Checks (`apps/web/`)

```powershell
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
```

### 7. Anti-Slop, Cache, Security, API, CLI & Browser Verification

```powershell
npx --no-install impeccable detect --sarif apps/web/src/ > impeccable.sarif
node --test scripts/test_curriculum_cache.mjs
node --test scripts/test_batch_b_security.mjs
pytest tests/test_tokens.py tests/test_content.py tests/test_exports.py tests/test_studio_content.py tests/test_api.py tests/test_cli.py tests/test_d1_sync.py
pytest tests/test_browser.py
```

## Licensing

- **Curriculum Content (`content/`):** [Creative Commons Attribution 4.0 International (CC BY 4.0)](./content/LICENSE)
- **Platform Source Code:** MIT License
