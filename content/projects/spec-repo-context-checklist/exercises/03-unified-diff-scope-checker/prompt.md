# Unified Diff Parser & Scope Boundary Checker

Implement a pure-Python unified diff parser and scope boundary checker that ensures candidate patches only modify allowed files and never tamper with protected paths such as test suites or lockfiles.

## Expected Behavior

- `extract_diff_paths(diff_text)` parses git unified diff blocks (`diff --git ...`, `--- ...`, `+++ ...`, `rename from ...`, `rename to ...`) and returns a list of file records:
  `{"old_path": str | None, "new_path": str | None, "change_type": "added" | "deleted" | "renamed" | "modified"}`.
- Strip leading `a/` and `b/` prefixes from `---`/`+++` paths and convert `/dev/null` to `None`.
- Raise `ValueError` if `diff_text` is empty/whitespace, contains zero recognizable file diff headers, or contains unsafe path traversal (`..` segment or absolute path other than `/dev/null`).
- `check_diff_scope(diff_text, allowed_patterns, protected_patterns=None)` collects every non-`None` path (`old_path` and `new_path`) touched by the diff, matches using `fnmatch`, and returns:
  `{"in_scope": bool, "touched_paths": sorted_list, "out_of_scope_paths": sorted_list, "protected_violations": sorted_list}`.
  `in_scope` is `True` only when both `out_of_scope_paths` and `protected_violations` are empty.
