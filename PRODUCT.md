# ShipMap — Product Contract (`PRODUCT.md`)

## 1. Core Thesis

**AI does not teach on ShipMap.**

ShipMap is a free, open-source, project-driven engineering roadmap for applied software and AI engineers. Learners build real systems in bounded, sequential steps—consulting vetted human-authored books, RFCs, official specifications, papers, and production open-source codebases rather than passive video tutorials or AI chat tutors.

## 2. Target Personas

1. **CS Students & Early-Career Engineers:** Moving past tutorial loops and isolated toy algorithms into testable, portfolio-grade software systems.
2. **Applied AI & Transitioning Engineers:** Practicing engineers entering Gen AI, AI-First spec-driven coding, or Benchmark/Evaluation engineering with rigorous verification standards.
3. **Specialization Up-Skillers:** Frontend, Backend, QA, and DevOps engineers expanding across adjacent stacks with concrete deliverables.

## 3. Curriculum Taxonomy (10 Active Tracks · 42 Projects · 126 Exercises · 89 Concepts · 75 Sources · 20 Principles)

| Track | Title | Current Status |
| :--- | :--- | :--- |
| `00` | Shared Engineering Foundation | Active (4 projects, 12 exercises) |
| `01` | Core SDE / SWE | Active (4 projects, 12 exercises) |
| `02` | Frontend Engineering | Active (4 projects, 12 exercises) |
| `03` | Backend Engineering | Active (4 projects, 12 exercises) |
| `04` | Fullstack Engineering | Active (4 projects, 12 exercises) |
| `05` | Gen AI Engineering | Active (5 projects, 15 exercises) |
| `06` | AI-First / AI Coding Engineering | Active (4 projects, 12 exercises) |
| `07` | Benchmark & Evaluation Engineering | Active (5 projects, 15 exercises) |
| `08` | QA / Automation QA (SDET) | Active (4 projects, 12 exercises) |
| `09` | DevOps / SRE / Platform | Active (4 projects, 12 exercises) |

### 4-Tier Pedagogical Hierarchy & 4-Stage End-to-End Progression

Every track progresses end-to-end across four explicit learner stages (**Stage 0: First Principles** `Start from Scratch` -> **Stage 1: Beginner** -> **Stage 2: Intermediate** -> **Stage 3: Advanced**):

1. **Track:** Career path forming a directed acyclic graph (DAG) of prerequisites.
2. **Project:** Portfolio deliverable with `stage`, `plain_english_summary`, `Builds On`, `First Pass`, `Exercise Sequence`, `Final Capstone`, and `Read & Investigate` (guided reading of real open-source repos).
3. **Exercise:** 1–3 hour atomic engineering step with `stage`, step-by-step `layman_steps` (`title`, `explanation`, optional everyday `analogy`) surfaced in the Studio `Plain English` tab and Pure Docs, problem statement, expected behavior, `Try First` mental-model prompts, `Explicit Scope Guardrails`, starter/test suites, and `Verification Spec`.
4. **Concept:** Crisp 2–3 sentence definition, `layman_steps` intuition walkthroughs, 75 vetted authoritative human sources (with real ISBNs/RFCs/URLs), and a 3-question diagnostic quiz (`Expected Answer`, `Explanation`, `Common Misconception`) across 89 concepts scheduled via FSRS-4.5 in `/review`.
5. **Engineering Principles (`/principles`):** Dedicated DB-backed reference page surfacing 20 cross-cutting software engineering heuristics (`SOLID`, `DRY`, `KISS`, `YAGNI`, `CAP`, `Defense in Depth`, `Boy Scout Rule`, `Rule of Three`, `Separation of Concerns`, and more) with practical examples and anti-patterns.

## 4. Architecture, Focus Studio & Local-First Execution Model

- **100% DB-Only Frontend ("Dumb UI") & `/admin` CMS:** Public routes read exclusively from **Cloudflare D1** (`shipmap-db`, or local SQLite via `SHIPMAP_SQLITE_PATH` for offline dev/CI) through a single traceable service (`curriculum-service.ts`) with singleflight stampede coalescing, Stale-While-Revalidate (`60s`/`300s`), lightweight D1 freshness watermark checks, stale-if-error backoff, instant `/admin` mutation invalidation, and `/api/curriculum/health` observability.
- **Zero Signup Required (+ Optional Google Login via Auth0):** Workspaces, named code snapshots, per-exercise Markdown notes, FSRS diagnostic cards, and editor preferences (Standard/Vim, font size) work 100% offline in IndexedDB (`Dexie.js`), with optional Auth0 OIDC (`Continue with Google`) syncing state cleanly to D1 via `/api/sync`.
- **In-Browser Tier 1 WASM + Tier 3 `shipmap-cli` Execution:** Python (`Pyodide` + `pytest`), SQL (`PGlite` PostgreSQL in WASM), and Node/TypeScript (`WebContainers`) execute inside COOP/COEP-isolated `/studio/*` routes without server compute cost, complemented by `shipmap-cli` (`packages/cli/`) for local Docker/Playwright/k6/eval verification.
- **Client-Side BYO-PDF Reader:** Learners attach their own local textbook PDFs to source citations using the browser's Origin Private File System (OPFS) + `react-pdf` with dark-mode inversion—zero files ever leave the learner's machine.

## 5. Explicit Boundaries & Non-Goals

- **No Low-Level Systems/Kernel Track:** OS kernels, device drivers, bare-metal firmware, x86/ARM assembly, custom allocators, and compiler backend codegen are strictly out of scope.
- **No AI Tutor / Chat Sidebar:** The platform never replaces human-authored reading or problem solving with conversational AI explanations.
- **No Copyrighted Material Hosting:** ShipMap stores source citations (ISBN, chapter/section, URL), never textbook PDFs.
- **Zero Synthetic Content:** Every track, project, exercise, concept, and citation must be real and verifiable. Placeholder copy (`TBD`, `coming soon`, lorem ipsum), fake testimonials, invented KPI numbers, and ungrounded counts are forbidden.
- **Strict Originality:** Zero layout, copy, code, or styling copied from `oser.cc` or any other roadmap site.
