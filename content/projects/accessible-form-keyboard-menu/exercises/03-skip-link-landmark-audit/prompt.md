# Skip-Link, Landmark & Heading-Hierarchy Auditor

Implement `auditPageOutline(input)` in `starter/landmark_audit.ts` to detect structural accessibility regressions in page landmarks, skip links, and heading levels.

## Expected Behavior

`auditPageOutline(input)` returns `{ passed: issues.length === 0, issues }` checking these rules:

1. **Main landmark count**: Count landmarks with `tag === "main"`. If count !== 1, emit `MAIN_COUNT_INVALID`.
2. **Skip link & target**:
   - If `input.skipLink` is `null` or `skipLink.label.trim()` is empty, emit `MISSING_SKIP_LINK`.
   - Else if `skipLink.href` does not start with `#` or no `main` landmark has `id === skipLink.href.slice(1)`, emit `BROKEN_SKIP_TARGET`.
3. **Unique `<nav>` accessible names**:
   - When 2 or more `nav` landmarks exist, every `nav` must have a non-empty trimmed `ariaLabel` and all trimmed `ariaLabel`s (case-insensitive) must be unique; otherwise emit `DUPLICATE_NAV_UNLABELED` (once per violation or once for the rule).
4. **Heading hierarchy**:
   - Count `level === 1` headings: if 0 emit `MISSING_H1`; if > 1 emit `MULTIPLE_H1`.
   - Walk headings sequentially: if `current.level > prev.level + 1`, emit `HEADING_LEVEL_SKIPPED`. Stepping back up (e.g., `h4` -> `h2`) is valid.
