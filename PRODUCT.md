# ShipMap — Product Contract (`PRODUCT.md`)

## 1. Core Thesis

**AI does not teach on ShipMap.**

ShipMap is a free, open-source, project-driven engineering roadmap for applied software and AI engineers. Learners build real systems in bounded, sequential steps—consulting vetted human-authored books, RFCs, official specifications, papers, and production open-source codebases rather than passive video tutorials or AI chat tutors.

## 2. Target Personas

1. **CS Students & Early-Career Engineers:** Moving past tutorial loops and isolated toy algorithms into testable, portfolio-grade software systems.
2. **Applied AI & Transitioning Engineers:** Practicing engineers entering Gen AI, AI-First spec-driven coding, or Benchmark/Evaluation engineering with rigorous verification standards.
3. **Specialization Up-Skillers:** Frontend, Backend, QA, and DevOps engineers expanding across adjacent stacks with concrete deliverables.

## 3. Curriculum Taxonomy (10 Tracks)

| Track | Title | Current Status |
| :--- | :--- | :--- |
| `00` | Shared Engineering Foundation | Active (2 projects, 3+ exercises each) |
| `01` | Core SDE / SWE | Metadata & DAG node |
| `02` | Frontend Engineering | Metadata & DAG node |
| `03` | Backend Engineering | Metadata & DAG node |
| `04` | Fullstack Engineering | Metadata & DAG node |
| `05` | Gen AI Engineering | Active (2 projects, 3+ exercises each) |
| `06` | AI-First / AI Coding Engineering | Active (1 flagship project, 3+ exercises) |
| `07` | Benchmark & Evaluation Engineering | Active (2 projects, 3+ exercises each) |
| `08` | QA / Automation QA (SDET) | Metadata & DAG node |
| `09` | DevOps / SRE / Platform | Metadata & DAG node |

### 4-Tier Pedagogical Hierarchy

1. **Track:** Career path forming a directed acyclic graph (DAG) of prerequisites.
2. **Project:** Medium-sized portfolio deliverable with `Builds On`, `First Pass`, `Exercise Sequence`, `Final Capstone`, and `Read & Investigate` (guided reading of real open-source repos).
3. **Exercise:** 1–3 hour atomic engineering step with problem statement, expected behavior, `Try First` mental-model prompts, `Explicit Scope Guardrails`, and `Verification Spec`.
4. **Concept:** Crisp 2–3 sentence definition, authoritative human sources (with real ISBNs/RFCs/URLs), and a 3-question diagnostic quiz (`Expected Answer`, `Explanation`, `Common Misconception`).

## 4. Focus Studio & Local-First Execution Model

- **Zero Signup Required:** Workspaces, named code snapshots, per-exercise Markdown notes, diagnostic quiz state, and editor preferences (Standard/Vim, font size) persist locally in the browser via IndexedDB (`Dexie.js`).
- **In-Browser Tier 1 WASM Execution:** Python (`Pyodide` + `pytest`), SQL (`PGlite` PostgreSQL in WASM), and Node/TypeScript (`WebContainers`) execute inside COOP/COEP-isolated `/studio/*` routes without server compute cost.
- **Client-Side BYO-PDF Reader:** Learners attach their own local textbook PDFs to `books.yaml` citations using the browser's Origin Private File System (OPFS) + `react-pdf` with dark-mode inversion—zero files ever leave the learner's machine.

## 5. Explicit Boundaries & Non-Goals

- **No Low-Level Systems/Kernel Track:** OS kernels, device drivers, bare-metal firmware, x86/ARM assembly, custom allocators, and compiler backend codegen are strictly out of scope.
- **No AI Tutor / Chat Sidebar:** The platform never replaces human-authored reading or problem solving with conversational AI explanations.
- **No Copyrighted Material Hosting:** ShipMap stores source citations (ISBN, chapter/section, URL), never textbook PDFs.
- **Zero Synthetic Content:** Every track, project, exercise, concept, and citation must be real and verifiable. Placeholder copy (`TBD`, `coming soon`, lorem ipsum), fake testimonials, invented KPI numbers, and ungrounded counts are forbidden.
- **Strict Originality:** Zero layout, copy, code, or styling copied from `oser.cc` or any other roadmap site.
