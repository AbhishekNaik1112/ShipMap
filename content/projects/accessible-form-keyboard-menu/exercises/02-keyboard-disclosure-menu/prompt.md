# Keyboard Menu Button & Focus Restoration Machine

Implement `createMenuState`, `reduceMenu`, and `getMenuButtonAriaProps` in `starter/menu_machine.ts` following the WAI-ARIA APG Menu Button keyboard contract.

## Expected Behavior

- `createMenuState({ triggerId, menuId, items })` initializes `isOpen: false`, `activeItemId: null`, `restoreFocusToId: null`, `lastActivatedId: null`.
- When closed:
  - `TRIGGER_CLICK` or `TRIGGER_KEY` with `"Enter"`, `" "`, or `"ArrowDown"` opens the menu, sets `activeItemId` to the first enabled item ID (`null` if all disabled), and sets `restoreFocusToId: null`.
  - `TRIGGER_KEY` with `"ArrowUp"` opens the menu and sets `activeItemId` to the last enabled item ID (`null` if all disabled).
- When open:
  - `TRIGGER_CLICK` closes the menu (`isOpen: false`, `activeItemId: null`, `restoreFocusToId: state.triggerId`).
  - `MENU_KEY` `"ArrowDown"` / `"ArrowUp"` move circularly among enabled items; `"Home"` jumps to first enabled item; `"End"` jumps to last enabled item.
  - `MENU_KEY` `"Escape"` closes and sets `restoreFocusToId: state.triggerId`.
  - `MENU_KEY` `"Tab"` or `OUTSIDE_DISMISS` closes and sets `restoreFocusToId: null`.
  - `MENU_KEY` `"Enter"` or `" "` activates `activeItemId` (if enabled), setting `lastActivatedId`, closing the menu, and restoring focus to `state.triggerId`.
  - `SELECT_ITEM` activates `itemId` if found and not disabled, setting `lastActivatedId`, closing the menu, and restoring focus to `state.triggerId`.
- `getMenuButtonAriaProps(state)` returns `{ id: state.triggerId, "aria-haspopup": "menu", "aria-expanded": state.isOpen, "aria-controls": state.menuId }`.
