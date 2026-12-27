# Optimistic Mutation Queue & Out-of-Order Safe Rollback

Implement `createBoardClientState`, `applyOptimisticUpdate`, `reconcileMutationSuccess`, and `rollbackMutationFailure` in `starter/optimistic_board.ts`.

## Expected Behavior

- `createBoardClientState(tasks)` returns `{ tasks: clonedTasks, pending: [], errorBanner: null }`.
- `applyOptimisticUpdate(state, mutationId, taskId, patch)`:
  - Throws `Error` if `taskId` is not found in `state.tasks`.
  - Records `{ mutationId, taskId, snapshot: { ...existingTask } }` in `pending`.
  - Applies `patch` (`title` and/or `status`) to that task in `tasks` and resets `errorBanner: null`.
- `reconcileMutationSuccess(state, mutationId, serverTask)`:
  - Removes `mutationId` from `pending`.
  - If no remaining pending mutation in the updated `pending` array targets `serverTask.id`, replaces the matching task in `tasks` with `{ ...serverTask }`.
  - If a newer pending mutation still targets `serverTask.id`, leaves the newer optimistic task intact.
- `rollbackMutationFailure(state, mutationId, errorMessage)`:
  - Finds `mutationId` in `state.pending`; if missing, returns `state`.
  - Removes `mutationId` from `pending` and sets `errorBanner: errorMessage`.
  - Restores `entry.snapshot` in `tasks` ONLY if no newer pending mutation for `entry.taskId` exists after `entry` in `state.pending`.
