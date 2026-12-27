# ShipMap — Delivery Plan

**Current Execution Target:** **Phase 4 + Batches A–D Complete** (100% DB-Only Cloudflare D1, 4-Stage End-to-End First-Principles-to-Advanced Ladder, Engineering Principles Page, Auth0 Google Login, `/admin` CMS, Tier 3 `shipmap-cli`, and Zero-Data Git Repo).
**Phase 1:** **Complete** (`main` at `06a4d65`, live on Vercel).
**Phase 2:** **Complete** (`main` at `da1f169`, live on Vercel).
**Phase 3:** **Complete** (`main` at `ba82b62`, live on Vercel).
**Phase 4:** **Complete** (10 active tracks, `shipmap-cli`, and community contribution workflow).
**Batches A–D:** **Complete** (Brand Favicon + SEO/AEO `/llms.txt`, Cloudflare D1 Curriculum & Auth0 Google Login + `/admin` CMS + Security/Rate-Limiting, Stampede-Proof Multi-Layer SWR/Watermark Cache + 100% DB-Only Frontend, `/principles` Page with 20 Core Principles, 4-Stage `First Principles -> Beginner -> Intermediate -> Advanced` Expansion across **42 projects / 126 exercises / 89 concepts / 75 sources**, and Zero-Data Repository Cleanup).

---

## Phase 1: Monorepo, Design System, Content Schema & Pure Docs Explorer (Complete — `main` @ `06a4d65`)

### Milestone 1 (M1): Repository, Anti-Slop Docs, Tokens & Scaffolds
- Initialized Git repository and `.gitignore`.
- Authored `README.md`, `PLAN.md`, `PRODUCT.md`, and `DESIGN.md` locking product thesis (*"AI does not teach on ShipMap"*), non-copying boundaries, and `R2 Composed` / `R1 Utility` design registers.
- Defined W3C DTCG OKLCH design tokens (`tokens/primitives.json`, `tokens/semantic.light.json`, `tokens/semantic.dark.json`).
- Built `scripts/build_tokens.py` (with `--check`) generating `apps/web/src/styles/tokens.css` (`@theme inline`, zero unlayered selectors) and `scripts/contrast_check.py` (sRGB gamut, WCAG 2.x, APCA).
- Configured root `package.json` (`impeccable`, `typescript`) and `pyproject.toml`, plus minimal Phase 1 placeholder scaffolds for `apps/api/` and `packages/cli/`.

### Milestone 2 (M2): Curriculum Schema, Validator, Exporter & Seed Content
- Implemented `scripts/content_models.py` (Pydantic v2), `scripts/validate_content.py` (schema, DAG cycles, referential integrity, 3-question quiz checks, starter/test syntax checks, placeholder & scope guard), and `scripts/export_content.py` (deterministic `shipmap-markdown.zip` and `shipmap-obsidian.zip` with `[[wikilinks]]`).
- Authored `content/LICENSE` (`CC BY 4.0`), `content/sources/books.yaml` (real human-authored books/RFCs/docs/papers/OSS repos), 10 track definitions (`00`–`09`), 7 active seed projects with 21 exercises across Tracks `00`, `05`, `06`, and `07`, and atomic concept files with 3-item diagnostic quizzes.

### Milestone 3 (M3): Phase 1 Web Application (`apps/web/`)
- Scaffolded Next.js 15 (App Router, React 19, strict TypeScript, Tailwind CSS v4, Radix UI, `@xyflow/react`, `lucide-react`, offline `geist` + `@fontsource/*` fonts) with COOP/COEP headers on `/studio/*`.
- Built `/` (`R2 Composed` ShipMap Explorer: track selector, `⌘K` search, React Flow DAG + Curriculum Table toggle, live selectable Exercise Preview), `/tracks/[track]/[project]` (Project Overview + ZIP downloads), `/docs/[[...slug]]` (`R1 Utility` Pure Docs with zero-JS `:has()` serif toggle & print styles), and `/studio/[[...slug]]` placeholder.

### Milestone 4 (M4): CI Gates, Browser Audit & Test Suite
- Configured `.github/workflows/ci.yml` and `scripts/verify_browser.py`.
- Implemented automated tests (`tests/test_content.py`, `tests/test_exports.py`, `tests/test_tokens.py`, `tests/test_browser.py`) verifying 4-viewport responsiveness (`375px`, `768px`, `1024px`, `1440px`), zero overflow/clipping, JS-disabled `/docs/*`, COOP/COEP headers, and `impeccable detect --sarif`.
- Shipped Phase 1 live at `https://shipmap-theta.vercel.app`.

---

## Phase 2: Focus Studio & Tier 1 WASM IDE (Complete — `main` @ `da1f169`)

### Milestone 1 (M1): Platform, Dependencies, Content Loader & Routes
- Added Phase 2 dependencies (`react-resizable-panels`, CodeMirror 6 + language modes + `@codemirror/merge` + `@replit/codemirror-vim`, `dexie`, `@electric-sql/pglite`, `@webcontainer/api`, `react-pdf`, `pdfjs-dist`) with clean React 19 / npm 10 & 11 lockfile compatibility.
- Added `apps/web/scripts/copy-assets.mjs` (`postinstall` & `prebuild`) copying `pdfjs-dist` worker and `pglite` WASM assets into same-origin `public/` paths for `COEP: require-corp` compliance.
- Implemented `apps/web/src/lib/studio-types.ts` and `apps/web/src/lib/studio-content.ts` with path-traversal containment checks, starter/test file bundling, and runtime capability mapping across all 21 exercises.
- Replaced `/studio/[[...slug]]` placeholder with `/studio` index, `/studio/[project]/[exercise]` workbench route (`generateStaticParams()`), `/studio/probe`, and `"Open in Studio"` / `"Launch Studio"` entry points from `/` and `/tracks/[track]/[project]`.

### Milestone 2 (M2): Dexie/OPFS Persistence, Left Pane & BYO-PDF Drawer
- Implemented `apps/web/src/lib/studio-db.ts` (Dexie `shipmap-studio-db`, custom React 19 `useLiveQuery`, OPFS + IndexedDB fallback PDF storage, workspaces, snapshots, exercise/project notes, quiz progress, editor preferences, and runtime receipts).
- Built `LeftSpecPane` (`Task`, `Concepts & Sources`, `Quiz` self-check tally & reveals, `Notes` with Exercise/Project scope toggle, `[[slug]]` wikilink resolution, and `⌘⇧N` code snippet import).
- Built `ByoPdfDrawer` + `PdfViewerCanvas` (`react-pdf` client-only dynamic import, outline bookmark extraction, `"Find cited section"`, in-PDF text search, zoom, dark-mode inversion toggle, 100% zero-upload client storage).

### Milestone 3 (M3): Center Pane (CodeMirror 6, Vim & MergeView)
- Built custom ShipMap OKLCH CodeMirror 6 theme (`shipmap-cm-theme.ts`, zero purple/indigo syntax tokens, live `data-theme` sync via `MutationObserver`) and language/selection helpers (`shipmap-cm-language.ts`).
- Built `CenterEditorPane` (multi-file tabs with read-only `tests/*` locks, `STD`/`VIM` mode toggle, `A-`/`A+` font size controls, `Mod-Shift-n` snippet bridge, Reset to Starter with automatic `"Pre-reset backup"` snapshot).
- Built `SnapshotDiffDrawer` using `@codemirror/merge` `MergeView` for side-by-side diffs and 1-click workspace revert.

### Milestone 4 (M4): Runtime Pane (Pyodide, PGlite, WebContainers, Local CLI)
- Built lazy-loaded `PyodidePanel` + dedicated module worker (`pyodide.worker.ts`) with per-run `sys.modules` / `importlib` / `linecache` eviction, `pytest` execution (`capsys`-compatible, no `-s`), and structured test breakdowns.
- Built `PGlitePanel` (same-origin `/wasm/pglite/` assets, `pg.exec()` multi-statement SQL console, sample ledger migration, `EXPLAIN ANALYZE`, and Table & Index Inspector for `sql-expense-ledger`).
- Built `WebContainerPanel` + `webcontainer-runner.ts` (module-level singleton boot, TS relative specifier rewriting + ESM transpilation for `node --test`, and graceful offline/restricted fallback).
- Built `LocalCliPanel` with copyable `shipmap verify` / `verification_spec.command`, persisted rubric checklists, and `"Mark Self-Verified"` receipt toggle.

### Milestone 5 (M5): Workbench Shell, Studio CSS, Verification & Docs
- Built `StudioWorkbench` (`react-resizable-panels` 3-pane desktop layout, `< 1024px` 3-tab mobile/tablet layout, always-visible `<h1>` & studio sub-bar with prev/next navigation, live authoritative `workspaceFiles` buffer with debounced Dexie persistence, `⌘⇧N` & BYO-PDF bridges).
- Added `@layer components` Studio resize handle, CodeMirror scrollbar, wikilink, and `react-pdf` layout rules in `apps/web/src/styles/globals.css`.
- Extended `tests/test_studio_content.py`, `scripts/verify_browser.py`, and `tests/test_browser.py` for full Phase 2 Studio, COOP/COEP, responsive, and runtime verification.

---

## Phase 3: FastAPI Backend, Auth, Guest-to-Account Sync, FSRS Daily Review & Discussions (Complete — `main` @ `ba82b62`)

### Milestone 1 (M1): FastAPI Backend, 8-Table Schema & REST API (`apps/api/`)
- Implemented the FastAPI backend (`Python 3.11+`, async SQLAlchemy 2.0, Pydantic v2, PostgreSQL 16 via `asyncpg` with `aiosqlite` zero-config local dev/testing, `redis>=5.0` with async-safe in-memory fallback when `REDIS_URL` is unset, Argon2id password hashing via `argon2-cffi`).
- Authored async Alembic initial migration (`apps/api/alembic/versions/0001_initial_schema.py`) and cross-dialect models for the 8-table schema: `users`, `user_progress`, `user_workspaces`, `code_snapshots`, `user_notes`, `fsrs_review_cards`, `cli_submissions`, and `discussions`.
- Implemented `/api/v1` endpoints:
  - Health (`GET /api/v1/health`) and curriculum endpoints (`GET /api/v1/tracks`, `GET /api/v1/tracks/{slug}`, `GET /api/v1/exercises/{slug:path}`).
  - Minimal privacy-first auth (`POST /api/v1/auth/register`, `login`, `logout`, `GET /api/v1/auth/me`, full JSON `GET /api/v1/auth/export`, 1-click cascading `DELETE /api/v1/auth/account`) with signed `HttpOnly` `SameSite=Lax` session cookies, plus config-driven GitHub OAuth hooks (`/api/v1/auth/github/status`, `login`, `callback`).
  - LWW workspace & progress sync (`GET/PUT /api/v1/me/workspaces/{exercise_id}`, `GET/POST/DELETE .../snapshots`, `GET /api/v1/me/progress`, `GET/PUT /api/v1/me/progress/{exercise_id}`).
  - Markdown notes (`GET/PUT /api/v1/me/notes/{exercise_id}`, `GET /api/v1/me/notes/search?q=...`) with automatic `[[project-slug]]` link extraction into `linked_projects_array`.
  - Deterministic FSRS-4.5 review queue & sync (`GET /api/v1/me/review/queue`, `POST /api/v1/me/review/sync`, `PUT/POST /api/v1/me/review/{quiz_item_id}`).
  - Tier 2 stateless sandbox execution proxy (`POST /api/v1/execute/run` with 20 runs/min sliding-window rate limiting and structured `503` when `SANDBOX_URL` is unset), HMAC-SHA256 `shipmap-cli` receipt ingestion (`POST /api/v1/cli/verify`), and gated exercise discussions/upvotes (`GET/POST /api/v1/exercises/{slug}/discussions`, `POST /api/v1/discussions/{id}/upvote`).

### Milestone 2 (M2): FSRS Daily Review, Guest-to-Account Sync & Studio Discussions (`apps/web/`)
- Implemented deterministic TypeScript FSRS-4.5 scheduler (`apps/web/src/lib/fsrs.ts`) matching backend math and extended Dexie (`studio-db.ts` `version(2)`) with `fsrsCards` and `localDiscussions` stores.
- Built `/review` (`DailyReviewWorkbench.tsx`, `R1 Utility` register) and added `Review` link to `SiteNavLinks.tsx`: SSG delivery of all 24 concepts × 3 quiz items (`72` cards), `Space` answer reveal + `1`–`4` recall rating shortcuts with predicted next intervals, offline Dexie persistence, and cloud sync when signed in.
- Built `AccountSyncDialog.tsx` in `SiteHeader.tsx`: always-available Local-First IndexedDB summary + 1-click JSON export backup, zero network requests when `NEXT_PUBLIC_API_URL` is unset, and Sign In / Register / GitHub OAuth / LWW Sync / Export / Sign Out / Delete Account controls when an API URL is configured.
- Added `Discussion` tab (`DiscussionTab.tsx`) to Studio `LeftSpecPane.tsx` supporting Q&A threads, spoiler-gated `"Show Your Implementation"` showcase toggle, and upvotes (Dexie `localDiscussions` offline or synced to `/api/v1` when signed in), plus best-effort Studio progress sync (`StudioWorkbench.tsx`).

### Milestone 3 (M3): CI, Browser Verification & Documentation
- Updated `.github/workflows/ci.yml` to install `apps/api[test]` and run `pytest tests/test_api.py` alongside token, contrast, content, export, studio, web build, SARIF, and Playwright gates.
- Extended `scripts/verify_browser.py` and `tests/test_browser.py` to audit `/review` across all 4 viewports (`375px`, `768px`, `1024px`, `1440px`) and light/dark themes, plus interactive checks for `/review` (`Space` + `1`–`4` persistence), Studio `Discussion` tab, and `Account` dialog backup export.
- Added comprehensive FastAPI backend tests (`tests/test_api.py`) and updated `PLAN.md` and `README.md`.

## Phase 4: Tier 3 `shipmap-cli`, Full 10-Track Expansion & Community Workflow (Complete)

### Milestone 1 (M1): Tier 3 Local CLI Companion (`packages/cli/` — `shipmap-cli`)
- Built installable `shipmap-cli` (`packages/cli/pyproject.toml`, entry point `shipmap = "shipmap_cli.cli:main"`) with `list`, `init`, `test`/`verify`, and `submit` subcommands.
- Implemented deterministic `test_suite_hash` (with CRLF/LF normalization) and `.shipmap.json` manifest tamper detection on `verify` and `submit`, plus structured runner adapters (`pytest`, `node --test`, Docker, Playwright, k6, and local LLM eval harnesses without storing or transmitting user LLM API keys).
- Implemented canonical HMAC-SHA256 receipt signing matching `/api/v1/cli/verify` (with `CLI_RECEIPT_SECRET` and `CLI_SIGNING_SECRET` alias support in `apps/api/app/config.py`) and `--dry-run` payload inspection, verified by `tests/test_cli.py`.

### Milestone 2 (M2): Full 10-Track Curriculum Expansion (`content/`)
- Activated all 6 remaining tracks (`01-core-sde`, `02-frontend-engineering`, `03-backend-engineering`, `04-fullstack-engineering`, `08-qa-sdet`, `09-devops-sre`) to `status: active`, bringing ShipMap to **10 active tracks, 13 flagship projects, and 39 exercises**.
- Authored runnable starter code, automated test suites (`pytest` / `node --test`), `read_and_investigate` real OSS codebase prompts, atomic concepts with 3-question diagnostic quizzes, and vetted human-authored sources in `content/sources/books.yaml`.
- Validated zero DAG cycles across tracks and projects (`scripts/validate_content.py`) and regenerated deterministic `shipmap-markdown.zip` and `shipmap-obsidian.zip` exports (`scripts/export_content.py --verify`).

### Milestone 3 (M3): Community Contribution Workflow, Web Parity & CI/Test Sync
- Authored [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md), and [`.github/ISSUE_TEMPLATE/curriculum-proposal.yml`](./.github/ISSUE_TEMPLATE/curriculum-proposal.yml) documenting the 4-tier hierarchy, source vetting, and verification gates.
- Mapped all 6 newly activated projects and 18 exercises in `apps/web/src/lib/studio-content.ts`, aligned `LocalCliPanel.tsx` with `shipmap init` / `shipmap verify` / `shipmap submit --dry-run`, removed hardcoded `72`-card / Phase 1 labels in `/review` and `/docs`, and scaled `DailyReviewWorkbench.tsx` remote queue fetching cleanly within API limits.
- Updated `.github/workflows/ci.yml` (installing `packages/cli[test]` and running `tests/test_cli.py`), `tests/test_content.py`, `tests/test_studio_content.py`, `tests/test_api.py`, `scripts/verify_browser.py`, and `tests/test_browser.py` for full 10-track dynamic coverage.

---

## Batch A, Batch B & Batch C: Brand Identity, Cloudflare D1 CMS, Auth0 & Stage-Wise Beginner-Friendly Curriculum (Complete)

### Batch A: Brand Identity, SEO & AEO
- Authored unified vector ShipMap compass/node favicon & header brand mark (`apps/web/src/app/icon.svg`, `SiteHeader.tsx`).
- Added dynamic SEO metadata, OpenGraph/sitemap/robots rules, and structured AEO `/llms.txt` index summarizing all active tracks, projects, stages, and Pure Docs URLs.

### Batch B: Cloudflare D1 Database, Auth0 Google Login & `/admin` CMS
- Provisioned 12-table Cloudflare D1 schema (`infra/d1/migrations/0001_shipmap_schema.sql`), deterministic SQL generator & REST sync (`scripts/sync_d1_content.py`, `apps/web/src/lib/d1-client.ts`, `d1-curriculum.ts`, `d1-auth-store.ts`), and `tests/test_d1_sync.py`.
- Implemented Auth0 OIDC sign-in/callback/session routes (`/api/auth/login`, `/api/auth/callback`, `/api/auth/logout`, `/api/auth/me`) with signed `HttpOnly` encrypted cookies, admin allowlist checks, D1 availability fallback (`/?auth_error=storage_unavailable`), and rate-limited `/api/admin/*` CRUD + Publish-to-D1 endpoints (`scripts/test_batch_b_security.mjs`).
- Built `/admin` CMS workbench for managing Tracks, Projects, Exercises, Concepts, and Sources without YAML editing.

### Batch C: Stage-Wise Progression (`1. Beginner` -> `2. Intermediate` -> `3. Advanced`) & Plain English Walkthroughs
- Extended `scripts/content_models.py`, `apps/web/src/lib/types.ts`, `scripts/export_content.py`, `scripts/sync_d1_content.py`, and `/admin` with `stage` (`beginner | intermediate | advanced`), `plain_english_summary`, and structured `layman_steps` (`title`, `explanation`, `analogy`).
- Authored **9 Stage 1 Beginner starter projects** (+27 beginner exercises, +27 concepts, +25 vetted human sources) and stage/plain-English fields across all existing items, bringing ShipMap to **10 active tracks, 22 projects, 66 exercises, 69 concepts, and 69 human sources** (`shipmap-markdown.zip` & `shipmap-obsidian.zip`, 170 files each).
- Added Explorer `Stage` filter bar (`All Stages`, `1. Beginner`, `2. Intermediate`, `3. Advanced`), `Start Here` & `StageBadge` indicators on DAG nodes, Curriculum Table rows, and Preview panel, Focus Studio `Plain English` first tab (`PlainEnglishTab.tsx` while preserving `Task` as default open), and zero-JS `/docs/*` Stage groupings + `In Plain English (Step-by-Step)` sections.

### DB-Only Frontend ("Dumb UI") & Multi-Layer Cache (Complete)
- Removed all runtime YAML/disk curriculum fallbacks from `apps/web/src/lib/curriculum-db.ts` and migrated all 9 public routes + `RootLayout` to `apps/web/src/lib/curriculum-service.ts` (`d1-client.ts` -> Cloudflare D1 in production, `SHIPMAP_SQLITE_PATH` in local/CI builds).
- Built `apps/web/src/lib/curriculum-cache.ts` + `scripts/test_curriculum_cache.mjs`: singleflight stampede coalescing, Stale-While-Revalidate (`60s` fresh / `300s` stale + ±10% jitter), lightweight D1 SQL freshness watermark check (avoids full table refetches when DB counts and `MAX(updated_at)` are unchanged), stale-if-error + `10s` error backoff, instant `/admin` mutation invalidation (`invalidateCurriculumCache()` + `revalidatePath("/", "layout")`), and `GET /api/curriculum/health` traceability endpoint.

### Batch D: Engineering Principles, 4-Stage End-to-End Curriculum & Zero-Data Repo (Complete)
- **DB-Backed Engineering Principles (`/principles`):** Added `infra/d1/migrations/0002_principles.sql` (`principles` table), `/principles` page + `PrinciplesDirectory` UI, D1 principles cache & `/admin` management covering **20 core software & distributed-systems principles** (`SOLID`, `DRY`, `KISS`, `YAGNI`, `CAP`, `Defense in Depth`, etc.).
- **4-Stage End-to-End Ladder (`0003_first_principles_stage.sql`):** Expanded every track (`00`–`09`) with explicit `0. First Principles` (`first_principles`) projects starting from raw fundamentals before `1. Beginner`, `2. Intermediate`, and `3. Advanced`, bringing live Cloudflare D1 (`shipmap-db`) to **10 tracks, 42 projects, 126 exercises, 89 concepts, 75 sources, and 20 principles**.
- **Option A Zero-Data Git Repository (`4cb3326` & `112465f`):** Removed static `content/` YAML/Markdown files, `infra/d1/seeds/`, and YAML sync/export scripts from Git; retained SQL migrations (`infra/d1/migrations/0001..0003`) plus a compact synthetic CI test fixture (`infra/d1/fixtures/ci_fixture.sql`) and repointed `apps/api`, `packages/cli`, `.github/workflows/ci.yml`, and Playwright verification directly to SQLite/D1.
