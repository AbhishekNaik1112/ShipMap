export interface ListboxItem {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface ListboxConfig {
  orientation?: "vertical" | "horizontal";
  multiselect?: boolean;
  loop?: boolean;
  typeaheadTimeoutMs?: number;
}

export interface ListboxState {
  items: ListboxItem[];
  orientation: "vertical" | "horizontal";
  multiselect: boolean;
  loop: boolean;
  typeaheadTimeoutMs: number;
  focusedId: string | null;
  selectedIds: string[];
  typeaheadBuffer: string;
  lastTypeaheadMs: number;
}

export type ListboxEvent =
  | { type: "KEY_DOWN"; key: string }
  | { type: "TYPE_CHAR"; char: string; nowMs: number }
  | { type: "SET_ITEMS"; items: ListboxItem[] };

export interface ListboxItemProps {
  role: "option";
  tabIndex: 0 | -1;
  "aria-selected": boolean;
  "aria-disabled": boolean;
}

export function createListboxState(
  items: ListboxItem[],
  config: ListboxConfig = {},
): ListboxState {
  const firstEnabled = items.find((item) => !item.disabled);
  return {
    items: [...items],
    orientation: config.orientation ?? "vertical",
    multiselect: config.multiselect ?? false,
    loop: config.loop ?? true,
    typeaheadTimeoutMs: config.typeaheadTimeoutMs ?? 500,
    focusedId: firstEnabled ? firstEnabled.id : null,
    selectedIds: [],
    typeaheadBuffer: "",
    lastTypeaheadMs: Number.NEGATIVE_INFINITY,
  };
}

export function reduceListbox(state: ListboxState, event: ListboxEvent): ListboxState {
  void state;
  void event;
  throw new Error("Implement reduceListbox for KEY_DOWN, TYPE_CHAR, and SET_ITEMS");
}

export function getItemProps(state: ListboxState, itemId: string): ListboxItemProps {
  void state;
  void itemId;
  throw new Error("Implement getItemProps");
}
