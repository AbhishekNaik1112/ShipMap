import assert from "node:assert/strict";
import test from "node:test";
import {
  createComboboxState,
  getComboboxAriaProps,
  reduceCombobox,
} from "../starter/combobox_machine.ts";

const OPTIONS = [
  { id: "opt-dis-top", label: "Archive (disabled)", disabled: true },
  { id: "opt-py", label: "Python" },
  { id: "opt-ts", label: "TypeScript" },
  { id: "opt-go", label: "Go (maintenance)", disabled: true },
  { id: "opt-rs", label: "Rust" },
];

test("arrow navigation skips disabled options and Enter commits selection", () => {
  let state = createComboboxState(OPTIONS, "lang-listbox");
  assert.equal(getComboboxAriaProps(state).input["aria-activedescendant"], null);

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "ArrowDown" });
  assert.equal(state.isOpen, true);
  assert.equal(state.activeOptionId, "opt-py");
  assert.equal(getComboboxAriaProps(state).input["aria-activedescendant"], "opt-py");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "ArrowDown" });
  assert.equal(state.activeOptionId, "opt-ts");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "ArrowDown" });
  assert.equal(state.activeOptionId, "opt-rs");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "ArrowUp" });
  assert.equal(state.activeOptionId, "opt-ts");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "Enter" });
  assert.equal(state.isOpen, false);
  assert.equal(state.selectedOptionId, "opt-ts");
  assert.equal(state.inputValue, "TypeScript");
  assert.equal(getComboboxAriaProps(state).input["aria-activedescendant"], null);
});

test("filtering, Home/End, Escape, and disabled SELECT_OPTION protection", () => {
  let state = createComboboxState(OPTIONS, "lang-listbox");
  state = reduceCombobox(state, { type: "INPUT_CHANGE", value: "t" });
  assert.deepEqual(
    state.filteredOptions.map((o) => o.id),
    ["opt-py", "opt-ts", "opt-go", "opt-rs"],
  );
  assert.equal(state.activeOptionId, "opt-py");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "End" });
  assert.equal(state.activeOptionId, "opt-rs");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "Home" });
  assert.equal(state.activeOptionId, "opt-py");

  state = reduceCombobox(state, { type: "KEY_DOWN", key: "Escape" });
  assert.equal(state.isOpen, false);
  assert.equal(state.inputValue, "t");
  assert.equal(state.activeOptionId, null);

  // Disabled option cannot be selected directly
  const unchanged = reduceCombobox(state, { type: "SELECT_OPTION", optionId: "opt-go" });
  assert.equal(unchanged.selectedOptionId, null);
});
