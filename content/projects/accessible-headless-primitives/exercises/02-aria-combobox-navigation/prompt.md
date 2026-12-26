# ARIA Combobox Filtering & Active-Descendant Reducer

Implement a pure TypeScript reducer for an editable WAI-ARIA 1.2 combobox with list autocomplete.

## Expected Behavior

- `createComboboxState(options: ComboboxOption[], listboxId: string): ComboboxState`:
  - Initializes `isOpen: false`, `inputValue: ""`, `filteredOptions: [...options]`, `activeOptionId: null`, `selectedOptionId: null`.
- `reduceCombobox(state: ComboboxState, event: ComboboxEvent): ComboboxState`:
  - `INPUT_CHANGE` (`value`):
    - Updates `inputValue = value`, sets `isOpen = true`.
    - Filters `state.options` where `opt.label.toLowerCase().includes(value.trim().toLowerCase())`.
    - Sets `activeOptionId` to the first non-disabled filtered option's `id`, or `null` if none.
  - `KEY_DOWN` (`key: "ArrowDown" | "ArrowUp" | "Home" | "End" | "Enter" | "Escape"`):
    - `ArrowDown`: if `!state.isOpen`, opens popup and sets `activeOptionId` to first enabled option in `filteredOptions`; if open, advances to the next enabled option in `filteredOptions` (wrapping to first).
    - `ArrowUp`: if `!state.isOpen`, opens popup and sets `activeOptionId` to last enabled option in `filteredOptions`; if open, moves to the previous enabled option in `filteredOptions` (wrapping to last).
    - `Home` / `End` (when open): moves `activeOptionId` to first / last enabled option in `filteredOptions`.
    - `Enter`: if open and `activeOptionId` matches an enabled option in `filteredOptions`, sets `selectedOptionId`, updates `inputValue = option.label`, sets `isOpen: false`, `activeOptionId: null`.
    - `Escape`: sets `isOpen: false`, `activeOptionId: null` without altering `inputValue`.
  - `SELECT_OPTION` (`optionId`):
    - Finds `optionId` in `state.options`; if found and `!option.disabled`, sets `selectedOptionId = option.id`, `inputValue = option.label`, `isOpen: false`, `activeOptionId: null`.
- `getComboboxAriaProps(state: ComboboxState)`:
  - Returns `{ input: { role: "combobox", "aria-expanded": state.isOpen, "aria-controls": state.listboxId, "aria-autocomplete": "list", "aria-activedescendant": state.isOpen ? state.activeOptionId : null }, listbox: { role: "listbox", id: state.listboxId } }`.
