# Semantic Accessible Form & Keyboard Menu Starter

Build foundational accessibility logic in pure, erasable TypeScript so forms, menu buttons, and page outlines satisfy WCAG 2.2 and WAI-ARIA Authoring Practices before reaching for complex component libraries.

## What You Will Build

1. **Accessible Form Validation & ARIA Error Binder (`01-semantic-form-validation-aria`)**: Validate fields, generate live-region summary text, focus the first invalid field, and bind `aria-invalid` + `aria-describedby` only after submission.
2. **Keyboard Disclosure Menu State Machine (`02-keyboard-disclosure-menu`)**: Handle `Enter`, `Space`, `ArrowDown`, `ArrowUp`, `Home`, `End`, and `Escape` while skipping disabled items and restoring trigger focus.
3. **Skip-Link, Landmark & Heading-Hierarchy Auditor (`03-skip-link-landmark-audit`)**: Detect missing skip targets, unlabeled duplicate `<nav>` landmarks, missing/multiple `<h1>` elements, and skipped heading levels.

## Why It Matters

Accessibility bugs are easiest and cheapest to prevent when state transitions and ARIA invariants live in testable pure TypeScript functions. This starter leads directly into the headless dialog, combobox, and listbox primitives project later in Track 02.
