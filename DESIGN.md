# ShipMap — Visual & Interaction Design Contract (`DESIGN.md`)

Every visual and structural decision in ShipMap must answer one question: *"Was this chosen for the engineer's task, or did it just happen?"*

## 1. Surface Expression Registers

### `R2 Composed` — ShipMap Explorer (`/`)
- Opens directly with a plain-language thesis statement paired with the live interactive **Track Selector**, **Stage Filter Stepper** (`All Stages`, `0. First Principles`, `1. Beginner`, `2. Intermediate`, `3. Advanced`), **Dual View Toggle** (React Flow DAG + Curriculum Table with `StageBadge` / `Start from Scratch` indicators), and **Selectable Exercise Preview**.
- **Explicitly Banned on `/`:**
  - Centered generic SaaS hero with marketing pill badge
  - 3-card feature grid or 4-KPI stat banner
  - Decorative charts, abstract gradient blobs, or fake logos/testimonials
  - Marketing filler headlines

### `R1 Utility` — Project Overview, Pure Docs (`/docs/*`), Principles (`/principles`), Studio (`/studio/*`), Review (`/review`) & Admin (`/admin`)
- Dense, calm, task-first interfaces with solid surfaces and hairline `1px` borders (plus unified vector brand mark in `apps/web/src/app/icon.svg` & `SiteHeader.tsx`).
- Focus Studio's `LeftSpecPane` places the `Plain English` walkthrough tab first while keeping `Task` selected by default.
- Stable pane geometry, direct technical labels, and `tabular-nums` on all numeric metrics (hours, minutes, counts, order indices).
- `/docs/*` renders Stage `0`/`1`/`2`/`3` groupings and `In Plain English (Step-by-Step)` sections and must remain 100% functional, navigable, and readable with **JavaScript disabled**, including native `<details>` quiz disclosures, native `<details>` mobile navigation, and CSS `:has(#docs-serif-toggle:checked)` serif reading mode.
- `/principles` renders DB-backed engineering principles grouped by domain with actionable guidance and common anti-patterns.

## 2. Color System (W3C DTCG OKLCH)

Tokens live in `tokens/primitives.json`, `tokens/semantic.light.json`, and `tokens/semantic.dark.json`, compiled deterministically by `scripts/build_tokens.py` into `apps/web/src/styles/tokens.css` (`@theme inline`).

- **Light Mode (Pure Docs default + Explorer light):** Warm paper canvas (`oklch(0.985 0.004 95)`), crisp white elevated surfaces (`oklch(1 0 0)`), deep charcoal ink, subtle stone hairline borders.
- **Dark Mode (Explorer dark + Studio default):** Neutral cool slate canvas (`oklch(0.15 0.01 255)`), elevated surface (`oklch(0.19 0.012 255)`), crisp alabaster ink, hairline slate borders.
- **Single Accent (Teal/Cyan, `oklch` hue ~`175–180`):** Reserved strictly for active selection, primary actions, focus rings, and interactive DAG/table highlights.
- **Banned Hues & Effects:**
  - Purple / indigo hues (`oklch` hue `265–315`) are strictly forbidden.
  - No gradient headline text fills, no neon box-shadow glows, no `backdrop-filter: blur` glassmorphism.
  - No color-only status indicators; status badges always pair color with explicit text labels/icons.

## 3. Typography & Geometry

- **UI & Headings:** `Geist Sans` (`--font-geist-sans`) loaded from local `geist` package (zero runtime network font fetches).
- **Code, Paths, Commands, Badges:** `JetBrains Mono` (`--font-jetbrains-mono`) loaded from `@fontsource/jetbrains-mono`.
- **Long-Form Reading Toggle (Docs):** `Newsreader` (`--font-newsreader`) loaded from `@fontsource/newsreader`.
- **Numeric Alignment:** `font-variant-numeric: tabular-nums` on all effort estimates, exercise numbers, and table columns.
- **Radii (Strictly Constrained):**
  - `4px` (`--radius-badge`) for compact badges and concept chips
  - `6px` (`--radius-control`) for buttons, inputs, and segmented tabs
  - `8px` (`--radius-panel`) for cards, panels, and command palette dialogs
  - Zero `rounded-2xl` / `rounded-full` bubbly containers (except small status dots).
- **Iconography:** Lucide SVG icons (`lucide-react`) only. Zero emoji icons anywhere in UI or docs chrome.

## 4. Motion, Layout Resilience & Accessibility Floor

- **Reduced Motion:** Every transition respects `@media (prefers-reduced-motion: reduce)` by collapsing durations to `0ms`. No transform/bounce/spring hover gimmicks.
- **Keyboard & Focus:** Every interactive element uses native HTML semantics (`<button>`, `<a>`, `<details>`, Radix primitives), visible `--color-focus-ring` focus indicators, and IME-safe `⌘K` / `Ctrl+K` command search.
- **Responsive Reflow (`375px`, `768px`, `1024px`, `1440px`):** Zero horizontal page overflow (`scrollWidth <= innerWidth`), zero clipped labels, and bounded concept chip lists with operable `+n` disclosure.
- **Contrast Floor (Verified in CI):** Every semantic fg/bg pair in both light and dark modes must stay strictly within sRGB gamut (`0.0 <= r,g,b <= 1.0`) and pass both WCAG 2.x (`>= 4.5:1` text, `>= 3.0:1` UI/large) and APCA (`Lc >= 60` body text, `Lc >= 45` UI/accent).
- **Deterministic Slop Gate:** `npx --no-install impeccable detect --sarif apps/web/src/` must report zero unresolved P0/P1 findings.
