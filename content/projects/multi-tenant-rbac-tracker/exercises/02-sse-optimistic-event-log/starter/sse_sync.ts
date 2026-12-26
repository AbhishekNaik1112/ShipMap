export type IssueEventType = "issue.created" | "issue.updated" | "issue.closed";

export interface IssueEvent {
  seq: number;
  eventType: IssueEventType;
  issueId: string;
  clientMutationId?: string;
  payload: {
    title?: string;
    status?: "open" | "closed";
  };
}

export interface IssueState {
  id: string;
  title: string;
  status: "open" | "closed";
  lastSeq: number;
  pendingMutationId?: string;
}

export function formatSseFrame(event: IssueEvent): string {
  void event;
  throw new Error("Implement formatSseFrame");
}

export function replaySince(
  events: readonly IssueEvent[],
  lastEventId: string | number | null | undefined,
): IssueEvent[] {
  void events;
  void lastEventId;
  throw new Error("Implement replaySince with Last-Event-ID validation");
}

export class OptimisticIssueStore {
  applyOptimistic(
    issueId: string,
    mutationId: string,
    patch: { title?: string; status?: "open" | "closed" },
  ): IssueState {
    void issueId;
    void mutationId;
    void patch;
    throw new Error("Implement applyOptimistic");
  }

  reconcileServerEvent(event: IssueEvent): boolean {
    void event;
    throw new Error("Implement reconcileServerEvent");
  }

  rollbackOptimistic(mutationId: string): boolean {
    void mutationId;
    throw new Error("Implement rollbackOptimistic");
  }

  getIssue(issueId: string): IssueState | undefined {
    void issueId;
    throw new Error("Implement getIssue");
  }
}
