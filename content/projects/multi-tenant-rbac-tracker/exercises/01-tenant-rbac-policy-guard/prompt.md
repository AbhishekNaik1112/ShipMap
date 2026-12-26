# Tenant-First RBAC Policy Guard (TypeScript)

Implement a fail-closed, tenant-isolated RBAC policy evaluator for issue tracker operations.

## Expected Behavior

- `evaluateAccess(actor, action, resource)` returns `{ allowed, reason, statusCode }`:
  1. **Tenant boundary first**: If `actor.tenantId` is blank, `resource.tenantId` is blank, or `actor.tenantId !== resource.tenantId`, return `{ allowed: false, statusCode: 404, reason: "Resource not found in actor tenant" }`.
  2. **Role capability matrix** (inside matching tenant):
     - `viewer`: `"issue:read"` only.
     - `member`: `"issue:read"`, `"issue:create"`, and `"issue:update"` **only when** `resource.authorId === actor.userId` and `!resource.locked` (locked or foreign-authored updates return `statusCode: 403`).
     - `admin`: `"issue:read"`, `"issue:create"`, `"issue:update"`, `"issue:delete"` (on any issue in the same tenant, including locked or other-author issues).
     - `owner`: all actions including `"billing:manage"`.
  3. Any unrecognized role or action fails closed with `{ allowed: false, statusCode: 403, reason: ... }`.
- `assertAuthorized(actor, action, resource)` throws an `Error` prefixed with `[404]` or `[403]` when denied.
- `filterVisibleIssues(actor, issues)` returns only issues belonging to `actor.tenantId` in original order.
