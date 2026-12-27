export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface CreateTaskDto {
  title: string;
  priority: TaskPriority;
  tags: string[];
}

export interface ContractFieldError {
  field: string;
  message: string;
}

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: ContractFieldError[] };

export function parseCreateTaskDto(raw: unknown): ParseResult<CreateTaskDto> {
  void raw;
  throw new Error("Implement parseCreateTaskDto");
}

export function canTransitionTaskStatus(from: TaskStatus, to: TaskStatus): boolean {
  void from;
  void to;
  throw new Error("Implement canTransitionTaskStatus");
}
