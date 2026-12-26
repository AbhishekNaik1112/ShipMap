# Modal Dialog Focus Trap & Restoration State Machine

Implement a pure, immutable TypeScript reducer for a WAI-ARIA modal dialog focus trap.

## Expected Behavior

- `createDialogState(config: { dialogId: string; titleId: string; closeOnEscape?: boolean })`:
  - Returns closed `DialogState` (`isOpen: false`, `triggerId: null`, `activeFocusId: null`, `restoreFocusToId: null`, `focusableIds: []`, `closeOnEscape: config.closeOnEscape ?? true`).
- `reduceDialog(state: DialogState, event: DialogEvent): DialogState`:
  - `OPEN` (`triggerId`, `focusableIds`, `initialFocusId?`):
    - Sets `isOpen: true`, `triggerId: event.triggerId`, `restoreFocusToId: null`, `focusableIds: [...event.focusableIds]`.
    - Sets `activeFocusId` to `event.initialFocusId` if provided and present in `focusableIds`, else `focusableIds[0] ?? state.dialogId`.
  - `KEY_DOWN` (`key: "Tab" | "Escape"`, `shiftKey?`):
    - Ignored when `state.isOpen === false`.
    - `"Escape"`: if `state.closeOnEscape`, closes the dialog (`isOpen: false`, `activeFocusId: null`, `restoreFocusToId: state.triggerId`).
    - `"Tab"`:
      - If `focusableIds.length === 0`, keeps `activeFocusId: state.dialogId`.
      - If `shiftKey` is true, moves backward circularly (`(idx - 1 + len) % len`; if `activeFocusId` is not found in `focusableIds`, lands on `focusableIds[len - 1]`).
      - If `shiftKey` is false/omitted, moves forward circularly (`(idx + 1) % len`; if `activeFocusId` is not found, lands on `focusableIds[0]`).
  - `UPDATE_FOCUSABLES` (`focusableIds`):
    - Updates `focusableIds` to a copy of `event.focusableIds`.
    - If `state.isOpen` and `state.activeFocusId` is not in the new `focusableIds`, resets `activeFocusId` to `focusableIds[0] ?? state.dialogId`.
  - `CLOSE`: sets `isOpen: false`, `activeFocusId: null`, `restoreFocusToId: state.triggerId`.
- `getDialogAriaProps(state: DialogState)`:
  - Returns `{ id: state.dialogId, role: "dialog", "aria-modal": true, "aria-labelledby": state.titleId, tabIndex: -1, hidden: !state.isOpen, backgroundAriaHidden: state.isOpen }`.
