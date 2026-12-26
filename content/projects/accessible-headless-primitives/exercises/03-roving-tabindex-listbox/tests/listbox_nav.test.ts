import assert from "node:assert/strict";
import test from "node:test";
import { createListboxState, getItemProps, reduceListbox } from "../starter/listbox_nav.ts";

const ITEMS = [
  { id: "a1", label: "Apple" },
  { id: "a2", label: "Apricot" },
  { id: "b1", label: "Banana", disabled: true },
  { id: "c1", label: "Cherry" },
];

test("roving tabindex invariant, orientation gating, and multiselect toggling", () => {
  let state = createListboxState(ITEMS, {
    orientation: "vertical",
    multiselect: true,
    loop: true,
  });

  assert.equal(getItemProps(state, "a1").tabIndex, 0);
  assert.equal(getItemProps(state, "a2").tabIndex, -1);

  // Horizontal arrow ignored in vertical mode
  state = reduceListbox(state, { type: "KEY_DOWN", key: "ArrowRight" });
  assert.equal(state.focusedId, "a1");

  // Move to a2, then skip disabled b1 to c1
  state = reduceListbox(state, { type: "KEY_DOWN", key: "ArrowDown" });
  assert.equal(state.focusedId, "a2");
  state = reduceComboboxOrSpace(state);

  function reduceComboboxOrSpace(s: typeof state) {
    return reduceListbox(s, { type: "KEY_DOWN", key: " " });
  }

  state = reduceListbox(state, { type: "KEY_DOWN", key: "ArrowDown" });
  assert.equal(state.focusedId, "c1");
  state = reduceListbox(state, { type: "KEY_DOWN", key: "Enter" });
  assert.deepEqual(state.selectedIds, ["a2", "c1"]);
  assert.equal(getItemProps(state, "c1")["aria-selected"], true);
  assert.equal(getItemProps(state, "b1")["aria-disabled"], true);

  // Toggle a2 off
  state = reduceListbox(state, { type: "KEY_DOWN", key: "ArrowUp" });
  state = reduceListbox(state, { type: "KEY_DOWN", key: " " });
  assert.deepEqual(state.selectedIds, ["c1"]);
});

test("typeahead multi-char vs timeout reset and SET_ITEMS focus recovery", () => {
  let state = createListboxState(ITEMS, { typeaheadTimeoutMs: 500 });
  // Starting on Apple (a1), typing 'a' cycles to Apricot (a2)
  state = reduceListbox(state, { type: "TYPE_CHAR", char: "a", nowMs: 100 });
  assert.equal(state.focusedId, "a2");

  // Typing 'p' within 500ms keeps prefix "ap" on Apricot (a2)
  state = reduceListbox(state, { type: "TYPE_CHAR", char: "p", nowMs: 250 });
  assert.equal(state.focusedId, "a2");

  // After timeout (>500ms), 'c' resets buffer and jumps to Cherry
  state = reduceListbox(state, { type: "TYPE_CHAR", char: "c", nowMs: 900 });
  assert.equal(state.focusedId, "c1");

  // Disabling c1 forces roving tabindex recovery to an enabled item
  state = reduceListbox(state, {
    type: "SET_ITEMS",
    items: [
      { id: "a1", label: "Apple" },
      { id: "c1", label: "Cherry", disabled: true },
    ],
  });
  assert.equal(state.focusedId, "a1");
  assert.equal(getItemProps(state, "a1").tabIndex, 0);
  assert.equal(getItemProps(state, "c1").tabIndex, -1);
});
