export interface ComboboxOption {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface ComboboxState {
  listboxId: string;
  options: ComboboxOption[];
  filteredOptions: ComboboxOption[];
  inputValue: string;
  isOpen: boolean;
  activeOptionId: string | null;
  selectedOptionId: string | null;
}

export type ComboboxEvent =
  | { type: "INPUT_CHANGE"; value: string }
  | { type: "KEY_DOWN"; key: "ArrowDown" | "ArrowUp" | "Home" | "End" | "Enter" | "Escape" }
  | { type: "SELECT_OPTION"; optionId: string };

export interface ComboboxAriaProps {
  input: {
    role: "combobox";
    "aria-expanded": boolean;
    "aria-controls": string;
    "aria-autocomplete": "list";
    "aria-activedescendant": string | null;
  };
  listbox: {
    role: "listbox";
    id: string;
  };
}

export function createComboboxState(options: ComboboxOption[], listboxId: string): ComboboxState {
  return {
    listboxId,
    options: [...options],
    filteredOptions: [...options],
    inputValue: "",
    isOpen: false,
    activeOptionId: null,
    selectedOptionId: null,
  };
}

export function reduceCombobox(state: ComboboxState, event: ComboboxEvent): ComboboxState {
  void state;
  void event;
  throw new Error("Implement reduceCombobox for INPUT_CHANGE, KEY_DOWN, and SELECT_OPTION");
}

export function getComboboxAriaProps(state: ComboboxState): ComboboxAriaProps {
  void state;
  throw new Error("Implement getComboboxAriaProps");
}
