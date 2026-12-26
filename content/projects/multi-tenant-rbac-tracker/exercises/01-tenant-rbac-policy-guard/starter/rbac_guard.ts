export type Role = "viewer" | "member" | "admin" | "owner";

export type Action =
  | "issue:read"
  | "issue:create"
  | "issue:update"
  | "issue:delete"
  | "billing:manage";

export interface ActorContext {
  userId: string;
  tenantId: string;
  role: Role;
}

export interface IssueResource {
  id: string;
  tenantId: string;
  authorId: string;
  locked?: boolean;
}

export interface AuthzDecision {
  allowed: boolean;
  reason: string;
  statusCode: 200 | 403 | 404;
}

export function evaluateAccess(
  actor: ActorContext,
  action: Action,
  resource: IssueResource,
): AuthzDecision {
  void actor;
  void action;
  void resource;
  throw new Error("Implement evaluateAccess with tenant-first RBAC enforcement");
}

export function assertAuthorized(
  actor: ActorContext,
  action: Action,
  resource: IssueResource,
): void {
  void actor;
  void action;
  void resource;
  throw new Error("Implement assertAuthorized");
}

export function filterVisibleIssues(
  actor: ActorContext,
  issues: readonly IssueResource[],
): IssueResource[] {
  void actor;
  void issues;
  throw new Error("Implement filterVisibleIssues");
}
