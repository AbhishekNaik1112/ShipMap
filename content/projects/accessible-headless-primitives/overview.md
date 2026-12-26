# Accessible Headless Component Primitives & State Machine

Engineer keyboard-first, screen-reader-safe headless UI state machines in pure erasable TypeScript grounded in the WAI-ARIA Authoring Practices Guide (APG).

## What You Will Build

1. **Modal Dialog Focus Trap (`01-dialog-focus-state-machine`)**: Deterministic open/close reducer that traps circular `Tab`/`Shift+Tab` focus, handles empty focusable lists safely, and restores focus to the originating trigger.
2. **ARIA Combobox Navigation (`02-aria-combobox-navigation`)**: Editable combobox state machine with case-insensitive filtering, disabled-option skipping, wrapping arrow navigation, and `aria-activedescendant` tracking.
3. **Roving Tabindex Listbox (`03-roving-tabindex-listbox`)**: Single-tab-stop listbox controller supporting vertical/horizontal orientation, `Home`/`End`, multi-selection, and clock-driven typeahead cycling.

## Why It Matters

Headless state machines separate keyboard and ARIA correctness from styling frameworks, making complex interactive widgets deterministically testable without browser flakiness.
