# ShipMap

**ShipMap** is an open-source, project-driven engineering roadmap platform for applied software and AI engineering.

> **AI does not teach on ShipMap.**
> ShipMap is a structured roadmap of progressive engineering projects, atomic exercises, crisp concepts, and vetted human-authored sources (books, RFCs, official docs, peer-reviewed papers, and real open-source codebases)—never an AI chatbot tutor or video course.

## Scope

- **Applied Software & AI Tracks (`00`–`09`):** Shared Engineering Foundation, Core SDE/SWE, Frontend, Backend, Fullstack, Gen AI Engineering, AI-First Coding, Benchmark & Evaluation Engineering, QA/SDET, and DevOps/SRE.
- **Explicitly Excluded:** Low-level OS kernels, device drivers, bare-metal firmware, x86/ARM assembly, and compiler backend codegen.
- **Phase 1 Focus:** Content schema + CI validator, deterministic Markdown & Obsidian ZIP exports, W3C DTCG OKLCH design tokens, and the Next.js 15 Explorer, Project Overview, and zero-JS Pure Docs app. (See [`PLAN.md`](./PLAN.md) for Phases 2–4.)

## Quickstart (Phase 1)

### 1. Design Tokens & Contrast Audit

```powershell
uv run --offline --with pyyaml python scripts/build_tokens.py --check
uv run --offline --with pyyaml python scripts/contrast_check.py
```

### 2. Curriculum Validation & ZIP Exports

```powershell
uv run --offline --with "pydantic>=2" --with pyyaml python scripts/validate_content.py
uv run --offline --with pyyaml python scripts/export_content.py --verify
```

### 3. Web App (`apps/web/`)

```powershell
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
```

### 4. Anti-Slop & Browser Verification

```powershell
npx --no-install impeccable detect --sarif apps/web/src/ > impeccable.sarif
python scripts/verify_browser.py
```

## Licensing

- **Curriculum Content (`content/`):** [Creative Commons Attribution 4.0 International (CC BY 4.0)](./content/LICENSE)
- **Platform Source Code:** MIT License
