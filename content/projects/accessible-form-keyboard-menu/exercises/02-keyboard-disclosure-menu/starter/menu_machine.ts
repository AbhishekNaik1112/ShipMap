export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface MenuConfig {
  triggerId: string;
  menuId: string;
  items: MenuItem[];
}

export interface MenuState {
  triggerId: string;
  menuId: string;
  items: MenuItem[];
  isOpen: boolean;
  activeItemId: string | null;
  restoreFocusToId: string | null;
  lastActivatedId: string | null;
}

export type MenuEvent =
  | { type: "TRIGGER_CLICK" }
  | { type: "TRIGGER_KEY"; key: "Enter" | " " | "ArrowDown" | "ArrowUp" }
  | {
      type: "MENU_KEY";
      key: "ArrowDown" | "ArrowUp" | "Home" | "End" | "Escape" | "Enter" | " " | "Tab";
    }
  | { type: "SELECT_ITEM"; itemId: string }
  | { type: "OUTSIDE_DISMISS" };

export interface MenuButtonAriaProps {
  id: string;
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls": string;
}

export function createMenuState(config: MenuConfig): MenuState {
  return {
    triggerId: config.triggerId,
    menuId: config.menuId,
    items: config.items.map((item) => ({ ...item })),
    isOpen: false,
    activeItemId: null,
    restoreFocusToId: null,
    lastActivatedId: null,
  };
}

export function reduceMenu(state: MenuState, event: MenuEvent): MenuState {
  void state;
  void event;
  throw new Error("Implement reduceMenu for keyboard menu button transitions");
}

export function getMenuButtonAriaProps(state: MenuState): MenuButtonAriaProps {
  void state;
  throw new Error("Implement getMenuButtonAriaProps");
}
