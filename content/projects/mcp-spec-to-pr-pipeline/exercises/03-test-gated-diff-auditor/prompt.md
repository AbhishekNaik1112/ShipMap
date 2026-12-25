# Unified Diff Policy & Assertion-Tamper Auditor

Implement a Python unified-diff auditor that inspects candidate AI patches before a Spec-to-PR pipeline runs or opens a pull request.

## Expected Behavior

- `parse_unified_diff(patch_text)` extracts per-file records with `path`, `added_lines`, and `removed_lines` (ignoring hunk context lines starting with space `' '` and file headers `+++`/`---`).
- `audit_patch(patch_text, *, allow_test_edits=False, protected_prefixes=("tests/",))` checks:
  - Rejects edits touching any path under `protected_prefixes` when `allow_test_edits` is `False`.
  - Flags `test_tampering` violations if any added line introduces `@pytest.mark.skip` / `.skip(` or any removed line deletes an `assert ` statement in a test file.
- Returns `DiffAuditResult(approved: bool, touched_files: tuple[str, ...], violations: tuple[str, ...])`.
