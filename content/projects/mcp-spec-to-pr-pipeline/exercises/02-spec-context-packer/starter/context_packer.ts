export type FileRole = "spec" | "contract" | "test" | "impl";

export interface ContextFile {
  path: string;
  role: FileRole;
  content: string;
  relevanceScore?: number;
}

export interface PackedContext {
  files: ContextFile[];
  totalTokens: number;
  droppedPaths: string[];
}

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetExceededError";
  }
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function packContext(files: ContextFile[], maxTokens: number): PackedContext {
  void files;
  void maxTokens;
  throw new Error("Implement deterministic spec-first packContext");
}
