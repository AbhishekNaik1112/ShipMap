# ShipMap — Delivery Plan

**Current Execution Target:** **Phase 1 ONLY** (stopping for user review before Phase 2).
**Phases 2–4:** Planned roadmap — **pending user review** after Phase 1 gate passes.

---

## Phase 1: Monorepo, Design System, Content Schema & Pure Docs Explorer (Active)

### Milestone 1 (M1): Repository, Anti-Slop Docs, Tokens & Scaffolds
- Initialize Git repository and `.gitignore`.
- Author `README.md`, `PLAN.md`, `PRODUCT.md`, and `DESIGN.md` locking product thesis (*"AI does not teach on ShipMap"*), non-copying boundaries, and `R2 Composed` / `R1 Utility` design registers.
- Define W3C DTCG OKLCH design tokens (`tokens/primitives.json`, `tokens/semantic.light.json`, `tokens/semantic.dark.json`).
- Build `scripts/build_tokens.py` (with `--check`) generating `apps/web/src/styles/tokens.css` (`@theme inline`, zero unlayered selectors) and `scripts/contrast_check.py` (sRGB gamut, WCAG 2.x, APCA).
- Configure root `package.json` (`impeccable`, `typescript`) and `pyproject.toml`, plus minimal Phase 1 placeholder scaffolds for `apps/api/` and `packages/cli/`.

### Milestone 2 (M2): Curriculum Schema, Validator, Exporter & Seed Content
- Implement `scripts/content_models.py` (Pydantic v2), `scripts/validate_content.py` (schema, DAG cycles, referential integrity, 3-question quiz checks, starter/test syntax checks, placeholder & scope guard), and `scripts/export_content.py` (deterministic `shipmap-markdown.zip` and `shipmap-obsidian.zip` with `[[wikilinks]]`).
- Author `content/LICENSE` (`CC BY 4.0`), `content/sources/books.yaml` (real human-authored books/RFCs/docs/papers/OSS repos), 10 track definitions (`00`–`09`), 7 active seed projects with 3+ exercises each across Tracks `00`, `05`, `06`, and `07`, and atomic concept files with 3-item diagnostic quizzes.

### Milestone 3 (M3): Phase 1 Web Application (`apps/web/`)
- Scaffold Next.js 15 (App Router, React 19, strict TypeScript, Tailwind CSS v4, Radix UI, `@xyflow/react`, `lucide-react`, offline `geist` + `@fontsource/*` fonts) with COOP/COEP headers on `/studio/*`.
- Build `/` (`R2 Composed` ShipMap Explorer: track selector, `⌘K` search, React Flow DAG + Curriculum Table toggle, live selectable Exercise Preview), `/tracks/[track]/[project]` (Project Overview + ZIP downloads), `/docs/[[...slug]]` (`R1 Utility` Pure Docs with zero-JS `:has()` serif toggle & print styles), and `/studio/[[...slug]]` placeholder.

### Milestone 4 (M4): CI Gates, Browser Audit & Test Suite
- Configure `.github/workflows/ci.yml` and `scripts/verify_browser.py`.
- Implement automated tests (`tests/test_content.py`, `tests/test_exports.py`, `tests/test_tokens.py`, `tests/test_browser.py`) verifying 4-viewport responsiveness (`375px`, `768px`, `1024px`, `1440px`), zero overflow/clipping, JS-disabled `/docs/*`, COOP/COEP headers, and `impeccable detect --sarif`.
- Present Phase 1 verification evidence and stop for user review.

---

## Phase 2: Focus Studio & Tier 1 WASM IDE (Pending User Review)
- 3-pane resizable Focus Studio (`/studio/[project]/[exercise]`) under `R1 Utility`.
- CodeMirror 6 editor (Standard + Vim mode, file tree, named Snapshots with `MergeView` diff/revert).
- Client-side WASM runtimes: WebContainers (Node/TS/React), Pyodide (Python/`pytest`), PGlite (PostgreSQL in WASM).
- IndexedDB/OPFS local-first persistence + client-side BYO-PDF dark-mode reader + per-project Markdown notes.

## Phase 3: FastAPI Backend, Auth & FSRS Daily Review (Pending User Review)
- Full FastAPI + PostgreSQL 16 + Redis implementation in `apps/api/`.
- Minimal privacy-first auth (username/password Argon2id + GitHub OAuth) with seamless guest-to-account LWW workspace sync.
- FSRS spaced-repetition Daily Review (`/review`), Tier 2 rate-limited sandbox proxy, and gated exercise discussions.

## Phase 4: Tier 3 `shipmap-cli` & Full 10-Track Expansion (Pending User Review)
- Full `packages/cli/` (`shipmap-cli`) for Docker, Playwright, k6, and local LLM eval harnesses with signed verification receipts.
- Complete project authoring for Tracks `01`–`04`, `08`, and `09`, plus community curriculum contribution workflows.
