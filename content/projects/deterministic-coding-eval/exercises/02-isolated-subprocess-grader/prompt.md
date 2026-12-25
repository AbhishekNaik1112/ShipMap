# Isolated Subprocess Grader & Failure Taxonomy

Implement a subprocess-isolated Python grading runner that executes each candidate trial in a temporary directory with scrubbed environment variables and classifies outcomes accurately.

## Expected Behavior

- `grade_trial(candidate_code, test_code, *, timeout_seconds=2.0)` writes a combined runner script into a fresh `TemporaryDirectory` and launches `sys.executable -I` with a minimal scrubbed `env` (`PATH` only or minimal safe defaults, stripping host secrets).
- Captures exit codes and distinguishes:
  - `"passed"`: exit code `0`
  - `"timed_out"`: `subprocess.TimeoutExpired`
  - `"failed"`: exit code `1` (assertion failure)
  - `"error"`: syntax/import/runtime crash (e.g., exit code `2`)
- Returns `TrialOutcome(status, exit_code, stderr_excerpt, elapsed_ms)`.
