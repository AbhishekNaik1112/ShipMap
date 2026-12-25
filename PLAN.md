# ShipMap — Delivery Plan

**Current Execution Target:** **Phase 2 Complete** (Focus Studio & Tier 1 WASM IDE — stopping for user review before Phase 3).
**Phase 1:** **Complete** (`main` at `06a4d65`, live on Vercel).
**Phases 3–4:** Planned roadmap — **pending user review** after Phase 2 verification.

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

## Phase 2: Focus Studio & Tier 1 WASM IDE (Complete — Pending Final Review)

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

## Phase 3: FastAPI Backend, Auth & FSRS Daily Review (Pending User Review)
- Full FastAPI + PostgreSQL 16 + Redis implementation in `apps/api/`.
- Minimal privacy-first auth (username/password Argon2id + GitHub OAuth) with seamless guest-to-account LWW workspace sync.
- FSRS spaced-repetition Daily Review (`/review`), Tier 2 rate-limited sandbox proxy, and gated exercise discussions.

## Phase 4: Tier 3 `shipmap-cli` & Full 10-Track Expansion (Pending User Review)
- Full `packages/cli/` (`shipmap-cli`) for Docker, Playwright, k6, and local LLM eval harnesses with signed verification receipts.
- Complete project authoring for Tracks `01`–`04`, `08`, and `09`, plus community curriculum contribution workflows.
