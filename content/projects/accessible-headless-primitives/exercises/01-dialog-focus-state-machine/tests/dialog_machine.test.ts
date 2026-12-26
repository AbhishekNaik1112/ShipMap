import assert from "node:assert/strict";
import test from "node:test";
import { createDialogState, getDialogAriaProps, reduceDialog } from "../starter/dialog_machine.ts";

test("open, circular Tab/Shift+Tab trap, and Escape focus restoration", () => {
  let state = createDialogState({ dialogId: "confirm-modal", titleId: "confirm-title" });
  assert.equal(getDialogAriaProps(state).backgroundAriaHidden, false);

  state = reduceDialog(state, {
    type: "OPEN",
    triggerId: "delete-btn",
    focusableIds: ["cancel-btn", "confirm-btn", "close-icon"],
    initialFocusId: "confirm-btn",
  });
  assert.equal(state.isOpen, true);
  assert.equal(state.activeFocusId, "confirm-btn");
  assert.equal(getDialogAriaProps(state).backgroundAriaHidden, true);
  assert.equal(getDialogAriaProps(state)["aria-modal"], true);

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Tab" });
  assert.equal(state.activeFocusId, "close-icon");

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Tab" });
  assert.equal(state.activeFocusId, "cancel-btn");

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Tab", shiftKey: true });
  assert.equal(state.activeFocusId, "close-icon");

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Escape" });
  assert.equal(state.isOpen, false);
  assert.equal(state.activeFocusId, null);
  assert.equal(state.restoreFocusToId, "delete-btn");
  assert.equal(getDialogAriaProps(state).hidden, true);
  assert.equal(getDialogAriaProps(state).backgroundAriaHidden, false);
});

test("empty focusables fallback to dialogId and closeOnEscape=false blocks Escape", () => {
  let state = createDialogState({
    dialogId: "alert-modal",
    titleId: "alert-title",
    closeOnEscape: false,
  });

  state = reduceDialog(state, {
    type: "OPEN",
    triggerId: "open-alert",
    focusableIds: [],
  });
  assert.equal(state.activeFocusId, "alert-modal");

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Tab" });
  assert.equal(state.activeFocusId, "alert-modal");

  state = reduceDialog(state, { type: "KEY_DOWN", key: "Escape" });
  assert.equal(state.isOpen, true);

  state = reduceDialog(state, {
    type: "UPDATE_FOCUSABLES",
    focusableIds: ["ack-btn"],
  });
  assert.equal(state.activeFocusId, "ack-btn");
});
