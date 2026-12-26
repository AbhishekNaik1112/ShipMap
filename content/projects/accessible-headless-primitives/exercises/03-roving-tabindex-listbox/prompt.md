# Roving Tabindex & Typeahead Listbox Controller

Implement a pure TypeScript roving-tabindex listbox state machine supporting orientation-aware arrows, multi-selection, dynamic item updates, and timed typeahead.

## Expected Behavior

- `createListboxState(items: ListboxItem[], config?: ListboxConfig): ListboxState`:
  - Defaults: `orientation: "vertical"`, `multiselect: false`, `loop: true`, `typeaheadTimeoutMs: 500`.
  - Sets `focusedId` to the first item where `!item.disabled`, or `null` if none.
  - Initializes `selectedIds: []`, `typeaheadBuffer: ""`, `lastTypeaheadMs: -Infinity`.
- `reduceListbox(state: ListboxState, event: ListboxEvent): ListboxState`:
  - `KEY_DOWN` (`key`):
    - Orientation `"vertical"` responds to `ArrowDown`/`ArrowUp` (ignores `ArrowRight`/`ArrowLeft`).
    - Orientation `"horizontal"` responds to `ArrowRight`/`ArrowLeft` (ignores `ArrowDown`/`ArrowUp`).
    - `Home` / `End` move `focusedId` to first / last enabled item.
    - Navigation skips disabled items, wraps if `loop` is true, and clamps if `loop` is false.
    - `" "` (Space) or `"Enter"` on an enabled `focusedId`:
      - Single-select (`!multiselect`): `selectedIds = [focusedId]`.
      - Multi-select (`multiselect`): toggles `focusedId` membership in `selectedIds`.
  - `TYPE_CHAR` (`char: string`, `nowMs: number`):
    - Ignores non-single-character strings or whitespace when buffer is empty.
    - If `nowMs - state.lastTypeaheadMs > state.typeaheadTimeoutMs`, sets `nextBuffer = char.toLowerCase()`, else `nextBuffer = state.typeaheadBuffer + char.toLowerCase()`.
    - Searches enabled items whose `label.toLowerCase().startsWith(nextBuffer)`:
      - When `nextBuffer.length === 1`, starts searching strictly after `focusedId` (wrapping around) so repeated presses cycle across matches.
      - When `nextBuffer.length > 1`, starts searching from `focusedId` (inclusive, wrapping around) so continuing to type `'ap'` stays on `'Apple'` if it matches.
    - Updates `focusedId` if a match is found, and always updates `typeaheadBuffer = nextBuffer`, `lastTypeaheadMs = nowMs`.
  - `SET_ITEMS` (`items: ListboxItem[]`):
    - Replaces `items`, filters `selectedIds` to still-enabled item IDs, and ensures `focusedId` remains on an enabled item (falling back to the first enabled item or `null` if none).
- `getItemProps(state: ListboxState, itemId: string)`:
  - Returns `{ role: "option", tabIndex: state.focusedId === itemId ? 0 : -1, "aria-selected": state.selectedIds.includes(itemId), "aria-disabled": Boolean(item?.disabled) }`.
