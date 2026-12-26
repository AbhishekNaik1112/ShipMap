# Blue/Green Readiness Gate & Graceful Drain Controller (Python)

Implement a deterministic blue/green traffic cutover and graceful connection-draining state machine.

## Expected Behavior

- `BlueGreenController(active_slot="blue", blue_version="v1", green_version="v2", min_ready_checks=2)`:
  - Initializes `"blue"` and `"green"` `SlotState` entries (`healthy=True` and `ready_checks_passed=min_ready_checks` for the initial `active_slot`, `healthy=False` and `ready_checks_passed=0` for the standby slot).
- `record_probe(slot, *, ok) -> SlotState`:
  - Raises `ValueError` for unknown slot names.
  - If `ok=True`, increments `ready_checks_passed` and sets `healthy = ready_checks_passed >= min_ready_checks`.
  - If `ok=False`, resets `ready_checks_passed = 0` and sets `healthy = False`.
- `begin_request(request_id) -> str`:
  - Requires `active_slot` to be `healthy`; otherwise raises `RuntimeError`.
  - Rejects duplicate active `request_id` (`ValueError`), increments `slots[active_slot].active_connections`, records `request_id -> slot`, and returns the slot name.
- `finish_request(request_id) -> None`:
  - Decrements `active_connections` on the bound slot; if that slot is `draining` and `active_connections == 0`, sets `draining = False`.
- `cutover(target_slot) -> dict`:
  - Raises `ValueError` if `target_slot == active_slot` or unknown; raises `RuntimeError` if target slot is not `healthy`.
  - Switches `active_slot = target_slot`, sets previous slot's `draining = prev.active_connections > 0`, and returns `{"active_slot": target_slot, "draining_slot": prev_slot, "in_flight": prev.active_connections}`.
- `can_stop_slot(slot) -> bool`: returns `True` only when `slot != active_slot` and `slots[slot].active_connections == 0`.
- `rollback() -> str`: switches `active_slot` back to the standby slot if standby is `healthy` (else raises `RuntimeError`), sets `draining = False` on the restored slot, and returns the new `active_slot`.
