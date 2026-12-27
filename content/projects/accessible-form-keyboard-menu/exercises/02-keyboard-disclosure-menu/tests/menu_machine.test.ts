import assert from "node:assert/strict";
import test from "node:test";
import { createMenuState, getMenuButtonAriaProps, reduceMenu } from "../starter/menu_machine.ts";

const sampleItems = [
  { id: "edit", label: "Edit", disabled: true },
  { id: "duplicate", label: "Duplicate" },
  { id: "archive", label: "Archive" },
  { id: "delete", label: "Delete", disabled: true },
];

test("trigger ArrowDown skips disabled first item, wraps arrows, and Escape restores trigger focus", () => {
  let state = createMenuState({
    triggerId: "actions-btn",
    menuId: "actions-menu",
    items: sampleItems,
  });

  assert.deepEqual(getMenuButtonAriaProps(state), {
    id: "actions-btn",
    "aria-haspopup": "menu",
    "aria-expanded": false,
    "aria-controls": "actions-menu",
  });

  state = reduceMenu(state, { type: "TRIGGER_KEY", key: "ArrowDown" });
  assert.equal(state.isOpen, true);
  assert.equal(state.activeItemId, "duplicate");
  assert.equal(getMenuButtonAriaProps(state)["aria-expanded"], true);

  state = reduceMenu(state, { type: "MENU_KEY", key: "ArrowDown" });
  assert.equal(state.activeItemId, "archive");

  // Wraps past disabled "delete" and "edit" back to "duplicate"
  state = reduceMenu(state, { type: "MENU_KEY", key: "ArrowDown" });
  assert.equal(state.activeItemId, "duplicate");

  state = reduceMenu(state, { type: "MENU_KEY", key: "ArrowUp" });
  assert.equal(state.activeItemId, "archive");

  state = reduceMenu(state, { type: "MENU_KEY", key: "Escape" });
  assert.equal(state.isOpen, false);
  assert.equal(state.activeItemId, null);
  assert.equal(state.restoreFocusToId, "actions-btn");
});

test("ArrowUp on closed trigger opens last enabled item and Enter activates it", () => {
  let state = createMenuState({
    triggerId: "actions-btn",
    menuId: "actions-menu",
    items: sampleItems,
  });

  state = reduceMenu(state, { type: "TRIGGER_KEY", key: "ArrowUp" });
  assert.equal(state.isOpen, true);
  assert.equal(state.activeItemId, "archive");

  state = reduceMenu(state, { type: "MENU_KEY", key: "Home" });
  assert.equal(state.activeItemId, "duplicate");

  state = reduceMenu(state, { type: "MENU_KEY", key: "End" });
  assert.equal(state.activeItemId, "archive");

  state = reduceMenu(state, { type: "MENU_KEY", key: "Enter" });
  assert.equal(state.isOpen, false);
  assert.equal(state.lastActivatedId, "archive");
  assert.equal(state.restoreFocusToId, "actions-btn");
});

test("Tab and outside dismiss close without pulling focus back, and disabled SELECT_ITEM is ignored", () => {
  let state = createMenuState({
    triggerId: "actions-btn",
    menuId: "actions-menu",
    items: sampleItems,
  });

  state = reduceMenu(state, { type: "TRIGGER_CLICK" });
  assert.equal(state.isOpen, true);

  state = reduceMenu(state, { type: "SELECT_ITEM", itemId: "edit" });
  assert.equal(state.isOpen, true);
  assert.equal(state.lastActivatedId, null);

  state = reduceMenu(state, { type: "MENU_KEY", key: "Tab" });
  assert.equal(state.isOpen, false);
  assert.equal(state.restoreFocusToId, null);
});
