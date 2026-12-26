# Contributing to ShipMap

Thank you for contributing to **ShipMap**—an open-source, project-driven engineering roadmap and local-first workbench for applied software and AI engineering.

Every contribution must honor ShipMap's core contract ([`PRODUCT.md`](./PRODUCT.md) and [`DESIGN.md`](./DESIGN.md)):

> **AI does not teach on ShipMap.**
> Curriculum modules are built around progressive engineering deliverables, verifiable automated test suites, crisp concept definitions, and **real, human-authored sources**—never conversational AI tutors, synthetic citations, or placeholder copy.

---

## 1. Curriculum Scope & Guardrails

- **In Scope (Tracks `00`–`09`):** Applied software engineering, frontend, backend, fullstack, Gen AI engineering, AI-first spec-driven coding, benchmark & evaluation engineering, QA/SDET, and DevOps/SRE.
- **Strictly Out of Scope:** OS kernels, device drivers, bare-metal firmware, x86/ARM assembly, bootloaders, custom memory allocators, and compiler backend codegen (enforced by `scripts/validate_content.py`).
- **Forbidden Content:**
  - Placeholder markers (`TBD`, `FIXME`, `TODO`, `TODO:`, `lorem ipsum`, `coming soon`, `[placeholder]`, `insert ... here`).
  - AI tutor chat interfaces or synthetic/hallucinated citations.
  - Hosting or redistributing copyrighted textbooks or PDFs.
  - Copying layout, copy, code, or styling from `oser.cc` or other roadmap sites.

---

## 2. 4-Tier Curriculum Hierarchy & Schema

All curriculum files live under `content/` (licensed under [CC BY 4.0](./content/LICENSE)) and are validated by `scripts/content_models.py` (Pydantic v2) and `scripts/validate_content.py`.

1. **Track (`content/tracks/<track-id>.yaml`)**
   - Numbered `00` through `09`, lowercase kebab-case `id` matching the filename.
   - Forms a strict DAG via `builds_on_tracks` (zero cycles).
   - Active tracks (`status: active`) list `projects: [...]`; all 10 ShipMap tracks are active.
2. **Project (`content/projects/<project-slug>/project.yaml` + `overview.md`)**
   - Portfolio-grade deliverable with `track_id`, `difficulty` (`foundation` | `intermediate` | `advanced`), `estimated_hours`, `runtime_tier` (`wasm` | `cloud_sandbox` | `local_cli`), `stack`, `builds_on` (strict DAG of project IDs), `first_pass`, `final_capstone`, `read_and_investigate` (pointing to real public GitHub codebases + exact paths + focus questions), and at least 3 sequential `exercises`.
3. **Exercise (`content/projects/<project-slug>/exercises/<exercise-slug>/`)**
   - Contains `exercise.yaml`, `prompt.md`, `starter/`, and `tests/`.
   - `exercise.yaml` specifies `id` (`<project-slug>/<exercise-slug>`), `slug`, `order` (`>= 1`), `estimated_minutes`, `runtime_tier`, `concepts` (3–5 concept IDs), `try_first` (1–3 mental-model prompts), `scope_guardrails`, `verification_spec` (`mode`, `command`, `rubric`), `starter_files`, `test_files`, and `license: CC-BY-4.0`.
   - Starter code should compile/parse cleanly (`ast.parse` for Python, TypeScript parser for `.ts`/`.tsx`, JSON/YAML parsers) and fail tests deliberately until the learner implements the solution.
   - **Browser WASM Compatibility:** For `pyodide` exercises, keep starter and test files compatible with Python stdlib + `pytest` (or `pydantic`/`sqlite3` where declared in `apps/web/src/lib/studio-content.ts`). For `webcontainer` TypeScript exercises, use Node 22 erasable TypeScript syntax (no `enum`, `namespace`, or parameter properties), explicit `.ts` relative import specifiers, and `node:test` / `node:assert/strict`.
4. **Concept (`content/concepts/<concept-slug>.yaml`)**
   - `id` matching `<concept-slug>`, `title`, `license: CC-BY-4.0`, `definition` (40–650 characters), `tags`, `sources` (1+ references into `content/sources/books.yaml`), and `quiz` (**exactly 3** items).
   - Each quiz item requires a globally unique kebab-case `id`, `question` (>= 15 chars), `expected_answer` (>= 15 chars), `explanation` (>= 15 chars), and `common_misconception` (>= 15 chars).

---

## 3. Vetting Real Human-Authored Sources (`content/sources/books.yaml`)

Every citation in `content/sources/books.yaml` must be a real, independently verifiable human-authored reference:

- **`book`**: Must include real `authors`, `year`, `publisher`, a valid **ISBN-10 or ISBN-13 checksum** (`is_valid_isbn`), and an `https://` publisher/official URL.
- **`rfc` / `official_doc` / `paper` / `codebase`**: Must include real `authors` (or standards body/maintainers), `year`, and an `https://` canonical URL (e.g., `https://datatracker.ietf.org/...`, `https://github.com/...`, official specification docs, or arXiv/conference papers).
- Never invent ISBNs, publication years, chapter numbers, or URLs.

---

## 4. Required Local Verification Before Opening a PR

Run these gates from the repository root (`ShipMap/`):

### A. Curriculum Validation & Deterministic Exports

```bash
python scripts/validate_content.py
python scripts/export_content.py --verify
```

If you added or modified `content/`, commit the regenerated deterministic archives in `apps/web/public/exports/shipmap-markdown.zip` and `apps/web/public/exports/shipmap-obsidian.zip`.

### B. Verify Exercises Locally with `shipmap-cli`

Install the CLI companion and verify any new or modified exercises end-to-end:

```bash
pip install -e "packages/cli[test]"
shipmap list
shipmap init <project-slug> <exercise-slug> --dir /tmp/shipmap-check
shipmap verify /tmp/shipmap-check
shipmap submit /tmp/shipmap-check --api-url http://127.0.0.1:8000 --dry-run
```

Verify that:
- The unmodified starter files fail the official tests cleanly (no syntax errors or broken imports).
- Your reference solution (tested outside the committed starter stub) passes 100% of the official test suite under `shipmap verify`.

### C. Design Tokens, Contrast & Anti-Slop Checks (Required for UI / Token PRs)

```bash
python scripts/build_tokens.py --check
python scripts/contrast_check.py
npx --no-install impeccable detect --sarif apps/web/src/
```

All semantic color pairs must remain within sRGB gamut and pass WCAG 2.x + APCA contrast thresholds, and `impeccable` must report `0` blocking P0/P1 findings.

### D. Web Build, Python Tests & Playwright Browser Audit

```bash
pytest tests/test_tokens.py tests/test_content.py tests/test_exports.py tests/test_studio_content.py tests/test_api.py tests/test_cli.py
npm --prefix apps/web ci
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
python scripts/verify_browser.py --start-server
pytest tests/test_browser.py
```

If you add a new project or exercise and want it runnable in Focus Studio's browser runtimes, register its capabilities in `apps/web/src/lib/studio-content.ts` (`getRuntimeCapabilities`) and update `tests/test_studio_content.py`.

---

## 5. Licensing

- Contributions under `content/` are licensed under **[Creative Commons Attribution 4.0 International (CC BY 4.0)](./content/LICENSE)**.
- Platform code (`apps/`, `packages/`, `scripts/`, `tests/`) is licensed under the **MIT License**.
