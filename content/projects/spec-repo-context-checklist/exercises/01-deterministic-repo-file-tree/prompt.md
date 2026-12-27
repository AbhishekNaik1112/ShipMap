# Deterministic Repo File Tree & Context Bundler

Implement a reproducible repository context bundler that selects source files in deterministic POSIX order while pruning ignored directories, protecting secret files like `.env`, and tracking omitted files under a byte budget.

## Expected Behavior

- `select_repo_files(repo_root, include_globs=None, ignore_patterns=None, max_bytes=None)` walks `repo_root` and excludes `DEFAULT_IGNORED_DIRS` (`.git`, `.venv`, `__pycache__`, `node_modules`, `.pytest_cache`, `dist`), `DEFAULT_IGNORED_FILES` (`.env`, `.DS_Store`), and any user-supplied `ignore_patterns` (matched with `fnmatch` against both the POSIX relative path and filename).
- If `include_globs` is provided and non-empty, only files matching at least one glob pattern are included.
- Paths are normalized to POSIX format (`/` separators) and sorted lexicographically.
- If `max_bytes` is set (`int >= 0`), include files in sorted order whenever `total_bytes + size_bytes <= max_bytes`; files that do not fit are appended in order to `omitted_paths`.
- Raise `ValueError` if `repo_root` does not exist or is not a directory, or if `max_bytes is not None and max_bytes < 0`.
- `format_context_bundle(bundle)` renders each included file with a header `=== FILE: <path> (<size_bytes> bytes) ===` followed by its content, and includes an `Omitted paths:` section if `omitted_paths` is non-empty.
