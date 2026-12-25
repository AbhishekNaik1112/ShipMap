# ShipMap

**ShipMap** is an open-source, project-driven engineering roadmap platform and in-browser workbench for applied software and AI engineering.

**Live Production:** [https://shipmap-theta.vercel.app](https://shipmap-theta.vercel.app) · **Contracts:** [`PRODUCT.md`](./PRODUCT.md) · [`DESIGN.md`](./DESIGN.md) · [`PLAN.md`](./PLAN.md)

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

## Planned Roadmap (Phases 3–4)

- **Phase 3 (`apps/api/`):** FastAPI + PostgreSQL 16 + Redis backend, minimal privacy-first auth (Argon2id + GitHub OAuth), guest-to-account workspace sync, FSRS Daily Review queue (`/review`), Tier 2 sandbox proxy, and exercise discussions.
- **Phase 4 (`packages/cli/`):** `shipmap-cli` Tier 3 local runner for Docker, Playwright, k6, and LLM eval harnesses with signed verification receipts, plus full project authoring across Tracks `01`–`04`, `08`, and `09`.

## Repository Structure

```text
apps/web/       Next.js 15 App Router frontend (Explorer, Project Overview, Pure Docs, Focus Studio)
apps/api/       FastAPI backend scaffold (Phase 3)
packages/cli/   shipmap-cli Tier 3 local runner scaffold (Phase 4)
content/        CC BY 4.0 tracks, projects, exercises, concepts, and human source metadata
tokens/         W3C DTCG OKLCH design tokens (primitives, light, dark)
scripts/        Token compiler, contrast checker, Pydantic content validator, ZIP exporter, Playwright audit
tests/          Python unit, content, export, token, and Playwright browser suites
```

## Quickstart & Verification

### 1. Run Locally

```powershell
npm --prefix apps/web ci
npm --prefix apps/web run dev
```

### 2. Design Tokens & Contrast Audit

```powershell
uv run --offline --with pyyaml python scripts/build_tokens.py --check
uv run --offline --with pyyaml python scripts/contrast_check.py
```

### 3. Curriculum Validation & ZIP Exports

```powershell
uv run --offline --with "pydantic>=2" --with pyyaml python scripts/validate_content.py
uv run --offline --with pyyaml python scripts/export_content.py --verify
```

### 4. Web App Checks (`apps/web/`)

```powershell
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
```

### 5. Anti-Slop, Unit & Browser Verification

```powershell
npx --no-install impeccable detect --sarif apps/web/src/ > impeccable.sarif
python -m pytest
```

## Licensing

- **Curriculum Content (`content/`):** [Creative Commons Attribution 4.0 International (CC BY 4.0)](./content/LICENSE)
- **Platform Source Code:** MIT License
