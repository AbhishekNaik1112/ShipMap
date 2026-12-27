# Spec Acceptance Checklist Parser & Gate Evaluator

Implement a Markdown specification parser that extracts target files, invariants, and verification commands into a validated checklist, plus a gate evaluator that grades command execution receipts.

## Expected Behavior

- `parse_spec_markdown(markdown_text)` parses level-2 sections `## Target Files`, `## Invariants`, and `## Verification`.
- Bullet items starting with `- ` or `* ` inside each section are extracted (stripping surrounding backticks like `` `...` `` when present).
- Raise `ValueError` if `markdown_text` is blank, any of the three required headings is missing, or any of the three extracted lists is empty.
- Normalize `target_files` to POSIX forward slashes and raise `ValueError` if any target path is absolute (starts with `/` or a Windows drive like `C:`) or contains a `..` segment.
- `evaluate_checklist_coverage(spec, command_results)` checks every command in `spec["verification_commands"]` against `command_results` (`dict[str, int]` mapping command -> exit code), returning:
  `{"passed": bool, "total_checks": int, "passed_checks": int, "missing_commands": list[str], "failed_commands": list[str]}`.
