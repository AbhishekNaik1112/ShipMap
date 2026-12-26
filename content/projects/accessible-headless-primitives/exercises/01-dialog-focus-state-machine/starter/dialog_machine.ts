export interface DialogConfig {
  dialogId: string;
  titleId: string;
  closeOnEscape?: boolean;
}

export interface DialogState {
  dialogId: string;
  titleId: string;
  closeOnEscape: boolean;
  isOpen: boolean;
  triggerId: string | null;
  activeFocusId: string | null;
  restoreFocusToId: string | null;
  focusableIds: string[];
}

export type DialogEvent =
  | { type: "OPEN"; triggerId: string; focusableIds: string[]; initialFocusId?: string }
  | { type: "CLOSE" }
  | { type: "KEY_DOWN"; key: "Tab" | "Escape"; shiftKey?: boolean }
  | { type: "UPDATE_FOCUSABLES"; focusableIds: string[] };

export interface DialogAriaProps {
  id: string;
  role: "dialog";
  "aria-modal": true;
  "aria-labelledby": string;
  tabIndex: -1;
  hidden: boolean;
  backgroundAriaHidden: boolean;
}

export function createDialogState(config: DialogConfig): DialogState {
  return {
    dialogId: config.dialogId,
    titleId: config.titleId,
    closeOnEscape: config.closeOnEscape ?? true,
    isOpen: false,
    triggerId: null,
    activeFocusId: null,
    restoreFocusToId: null,
    focusableIds: [],
  };
}

export function reduceDialog(state: DialogState, event: DialogEvent): DialogState {
  void state;
  void event;
  throw new Error("Implement reduceDialog for OPEN, CLOSE, KEY_DOWN, and UPDATE_FOCUSABLES");
}

export function getDialogAriaProps(state: DialogState): DialogAriaProps {
  void state;
  throw new Error("Implement getDialogAriaProps");
}
