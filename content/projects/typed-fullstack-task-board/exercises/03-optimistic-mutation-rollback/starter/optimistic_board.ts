export type BoardTaskStatus = "todo" | "in_progress" | "done";

export interface BoardTask {
  id: string;
  title: string;
  status: BoardTaskStatus;
  version: number;
}

export interface PendingMutation {
  mutationId: string;
  taskId: string;
  snapshot: BoardTask;
}

export interface BoardClientState {
  tasks: BoardTask[];
  pending: PendingMutation[];
  errorBanner: string | null;
}

export interface TaskPatch {
  title?: string;
  status?: BoardTaskStatus;
}

export function createBoardClientState(tasks: readonly BoardTask[]): BoardClientState {
  return {
    tasks: tasks.map((t) => ({ ...t })),
    pending: [],
    errorBanner: null,
  };
}

export function applyOptimisticUpdate(
  state: BoardClientState,
  mutationId: string,
  taskId: string,
  patch: TaskPatch
): BoardClientState {
  void state;
  void mutationId;
  void taskId;
  void patch;
  throw new Error("Implement applyOptimisticUpdate");
}

export function reconcileMutationSuccess(
  state: BoardClientState,
  mutationId: string,
  serverTask: BoardTask
): BoardClientState {
  void state;
  void mutationId;
  void serverTask;
  throw new Error("Implement reconcileMutationSuccess");
}

export function rollbackMutationFailure(
  state: BoardClientState,
  mutationId: string,
  errorMessage: string
): BoardClientState {
  void state;
  void mutationId;
  void errorMessage;
  throw new Error("Implement rollbackMutationFailure");
}
