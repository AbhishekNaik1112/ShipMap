"""CI validator for ShipMap CC-BY-4.0 curriculum content."""

from __future__ import annotations

import argparse
import ast
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Iterable

import yaml
from pydantic import ValidationError

from content_models import Concept, Exercise, Project, SourcesRegistry, Track

STAGE_RANK: dict[str, int] = {
    "beginner": 1,
    "intermediate": 2,
    "advanced": 3,
}

PLACEHOLDER_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("TBD", re.compile(r"\bTBD\b")),
    ("FIXME", re.compile(r"\bFIXME\b")),
    ("lorem ipsum", re.compile(r"lorem\s+ipsum", re.IGNORECASE)),
    ("coming soon", re.compile(r"\bcoming\s+soon\b", re.IGNORECASE)),
    ("insert ... here", re.compile(r"\binsert\s+\S+(?:\s+\S+){0,3}\s+here\b", re.IGNORECASE)),
    ("[placeholder]", re.compile(r"\[placeholder\]", re.IGNORECASE)),
    ("TODO", re.compile(r"(?:\bTODO\b|TODO:)")),
)

OUT_OF_SCOPE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("OS kernel", re.compile(r"\b(?:os\s+kernel|kernel\s+module|kernel\s+panic|linux\s+kernel)\b", re.IGNORECASE)),
    ("device driver", re.compile(r"\bdevice\s+driver\b", re.IGNORECASE)),
    ("bare-metal", re.compile(r"\bbare[- ]metal\b", re.IGNORECASE)),
    ("x86/ARM assembly", re.compile(r"\b(?:x86(?:_64)?|arm64)\s+assembly\b", re.IGNORECASE)),
    ("bootloader", re.compile(r"\bboot\s*loader\b", re.IGNORECASE)),
    ("memory allocator", re.compile(r"\bcustom\s+(?:malloc|memory\s+allocator)\b", re.IGNORECASE)),
    ("page table / IDT", re.compile(r"\b(?:interrupt\s+descriptor\s+table|page\s+table\s+walk)\b", re.IGNORECASE)),
)


def _load_yaml(path: Path) -> object:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _detect_dag_cycles(graph: dict[str, list[str]], label: str, errors: list[str]) -> None:
    """Detect cycles in dependency graph where node -> list of prerequisite nodes."""
    WHITE, GRAY, BLACK = 0, 1, 2
    color: dict[str, int] = {node: WHITE for node in graph}
    stack: list[str] = []

    def dfs(node: str) -> None:
        color[node] = GRAY
        stack.append(node)
        for dep in graph.get(node, []):
            if dep not in graph:
                continue
            state = color[dep]
            if state == GRAY:
                idx = stack.index(dep)
                cycle_chain = " -> ".join([*stack[idx:], dep])
                errors.append(f"{label} dependency cycle detected: {cycle_chain}")
            elif state == WHITE:
                dfs(dep)
        stack.pop()
        color[node] = BLACK

    for node in sorted(graph):
        if color[node] == WHITE:
            dfs(node)


def _check_prose_guards(path: Path, errors: list[str]) -> None:
    text = path.read_text(encoding="utf-8")
    for label, pattern in PLACEHOLDER_PATTERNS:
        if pattern.search(text):
            errors.append(f"Placeholder marker ({label}) found in {path}")
    for label, pattern in OUT_OF_SCOPE_PATTERNS:
        if pattern.search(text):
            errors.append(f"Out-of-scope low-level topic ({label}) found in {path}")


def _resolve_typescript_module(repo_root: Path) -> Path | None:
    candidates = [
        repo_root / "node_modules" / "typescript",
        repo_root / "apps" / "web" / "node_modules" / "typescript",
    ]
    for candidate in candidates:
        if (candidate / "lib" / "typescript.js").is_file() or (candidate / "package.json").is_file():
            return candidate
    return None


def _find_global_python_with_treesitter() -> str | None:
    candidates: list[str] = []
    for exe in ("python", "python3"):
        resolved = shutil.which(exe)
        if resolved and resolved not in candidates:
            candidates.append(resolved)
    if sys.executable not in candidates:
        candidates.append(sys.executable)

    probe = "import tree_sitter, tree_sitter_typescript; print('ok')"
    for exe in candidates:
        try:
            res = subprocess.run(
                [exe, "-c", probe],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            if res.returncode == 0 and "ok" in res.stdout:
                return exe
        except OSError:
            continue
    return None


def _check_ts_files_with_node(ts_files: list[Path], ts_module_dir: Path, errors: list[str]) -> bool:
    node_exe = shutil.which("node")
    if not node_exe:
        return False

    script = (
        "const ts = require(process.argv[1]);\n"
        "const fs = require('fs');\n"
        "let failed = false;\n"
        "for (const file of process.argv.slice(2)) {\n"
        "  const src = fs.readFileSync(file, 'utf8');\n"
        "  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;\n"
        "  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);\n"
        "  if (sf.parseDiagnostics && sf.parseDiagnostics.length > 0) {\n"
        "    for (const d of sf.parseDiagnostics) {\n"
        "      const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ');\n"
        "      console.error(`${file}: ${msg}`);\n"
        "    }\n"
        "    failed = true;\n"
        "  }\n"
        "}\n"
        "process.exit(failed ? 1 : 0);\n"
    )
    res = subprocess.run(
        [node_exe, "-e", script, str(ts_module_dir), *[str(p) for p in ts_files]],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if res.returncode != 0:
        detail = (res.stderr or res.stdout).strip() or "TypeScript parse error"
        errors.append(f"TypeScript syntax check failed:\n{detail}")
    return True


def _check_ts_files_with_treesitter(ts_files: list[Path], py_exe: str, errors: list[str]) -> bool:
    script = (
        "import sys\n"
        "from pathlib import Path\n"
        "import tree_sitter_typescript as tst\n"
        "from tree_sitter import Language, Parser\n"
        "ts_lang = Language(tst.language_typescript())\n"
        "tsx_lang = Language(tst.language_tsx())\n"
        "failed = False\n"
        "for raw in sys.argv[1:]:\n"
        "    p = Path(raw)\n"
        "    lang = tsx_lang if p.suffix == '.tsx' else ts_lang\n"
        "    parser = Parser(lang)\n"
        "    tree = parser.parse(p.read_bytes())\n"
        "    if tree.root_node.has_error:\n"
        "        print(f'Syntax error in {p}', file=sys.stderr)\n"
        "        failed = True\n"
        "sys.exit(1 if failed else 0)\n"
    )
    res = subprocess.run(
        [py_exe, "-c", script, *[str(p) for p in ts_files]],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if res.returncode != 0:
        detail = (res.stderr or res.stdout).strip() or "Tree-sitter TypeScript parse error"
        errors.append(f"TypeScript syntax check failed:\n{detail}")
    return True


def _check_code_syntax(files: Iterable[Path], repo_root: Path, errors: list[str]) -> None:
    js_files: list[Path] = []
    ts_files: list[Path] = []

    for path in sorted(files):
        suffix = path.suffix.lower()
        if suffix == ".py":
            try:
                ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            except SyntaxError as exc:
                errors.append(f"Python syntax error in {path}:{exc.lineno}: {exc.msg}")
        elif suffix == ".json":
            try:
                json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc:
                errors.append(f"JSON syntax error in {path}:{exc.lineno}: {exc.msg}")
        elif suffix in (".yaml", ".yml"):
            try:
                yaml.safe_load(path.read_text(encoding="utf-8"))
            except yaml.YAMLError as exc:
                errors.append(f"YAML syntax error in {path}: {exc}")
        elif suffix in (".js", ".mjs"):
            js_files.append(path)
        elif suffix in (".ts", ".tsx"):
            ts_files.append(path)

    if js_files:
        node_exe = shutil.which("node")
        if not node_exe:
            errors.append("Node.js binary not found on PATH; cannot syntax-check .js/.mjs files")
        else:
            for js_path in js_files:
                res = subprocess.run(
                    [node_exe, "--check", str(js_path)],
                    capture_output=True,
                    text=True,
                    timeout=15,
                    check=False,
                )
                if res.returncode != 0:
                    detail = (res.stderr or res.stdout).strip()
                    errors.append(f"JS syntax error in {js_path}: {detail}")

    if ts_files:
        ts_mod = _resolve_typescript_module(repo_root)
        if ts_mod is not None and _check_ts_files_with_node(ts_files, ts_mod, errors):
            return
        py_exe = _find_global_python_with_treesitter()
        if py_exe is not None and _check_ts_files_with_treesitter(ts_files, py_exe, errors):
            return
        errors.append(
            "No TypeScript parser available (neither node+typescript nor python tree-sitter-typescript); "
            f"cannot syntax-check {len(ts_files)} .ts/.tsx files"
        )


def validate_content(content_dir: Path, repo_root: Path) -> tuple[bool, list[str], dict[str, int]]:
    errors: list[str] = []
    stats = {"sources": 0, "concepts": 0, "tracks": 0, "projects": 0, "exercises": 0, "code_files": 0}

    license_path = content_dir / "LICENSE"
    if not license_path.is_file():
        errors.append(f"Missing license file: {license_path}")
    else:
        lic_text = license_path.read_text(encoding="utf-8")
        if "CC BY 4.0" not in lic_text and "Attribution 4.0" not in lic_text:
            errors.append(f"{license_path} must declare Creative Commons Attribution 4.0 (CC BY 4.0)")

    # 1. Sources registry
    sources_path = content_dir / "sources" / "books.yaml"
    source_ids: set[str] = set()
    if not sources_path.is_file():
        errors.append(f"Missing sources registry: {sources_path}")
    else:
        _check_prose_guards(sources_path, errors)
        try:
            registry = SourcesRegistry.model_validate(_load_yaml(sources_path))
            source_ids = {s.id for s in registry.sources}
            stats["sources"] = len(registry.sources)
        except (ValidationError, yaml.YAMLError) as exc:
            errors.append(f"Invalid {sources_path}: {exc}")

    # 2. Concepts
    concepts_dir = content_dir / "concepts"
    concepts: dict[str, Concept] = {}
    global_quiz_ids: dict[str, str] = {}
    if not concepts_dir.is_dir():
        errors.append(f"Missing concepts directory: {concepts_dir}")
    else:
        for path in sorted(concepts_dir.glob("*.yaml")):
            _check_prose_guards(path, errors)
            try:
                concept = Concept.model_validate(_load_yaml(path))
            except (ValidationError, yaml.YAMLError) as exc:
                errors.append(f"Invalid concept {path}: {exc}")
                continue
            if concept.id != path.stem:
                errors.append(f"Concept id '{concept.id}' does not match filename '{path.name}'")
            for ref in concept.sources:
                if ref.source_id not in source_ids:
                    errors.append(
                        f"Concept '{concept.id}' references unknown source_id '{ref.source_id}'"
                    )
            for item in concept.quiz:
                if item.id in global_quiz_ids:
                    errors.append(
                        f"Duplicate quiz item id '{item.id}' across '{global_quiz_ids[item.id]}' and '{concept.id}'"
                    )
                else:
                    global_quiz_ids[item.id] = concept.id
            concepts[concept.id] = concept
        stats["concepts"] = len(concepts)

    # 3. Tracks
    tracks_dir = content_dir / "tracks"
    tracks: dict[str, Track] = {}
    seen_numbers: dict[str, str] = {}
    if not tracks_dir.is_dir():
        errors.append(f"Missing tracks directory: {tracks_dir}")
    else:
        for path in sorted(tracks_dir.glob("*.yaml")):
            _check_prose_guards(path, errors)
            try:
                track = Track.model_validate(_load_yaml(path))
            except (ValidationError, yaml.YAMLError) as exc:
                errors.append(f"Invalid track {path}: {exc}")
                continue
            if track.id != path.stem:
                errors.append(f"Track id '{track.id}' does not match filename '{path.name}'")
            if track.number in seen_numbers:
                errors.append(
                    f"Duplicate track number '{track.number}' on '{seen_numbers[track.number]}' and '{track.id}'"
                )
            else:
                seen_numbers[track.number] = track.id
            tracks[track.id] = track
        stats["tracks"] = len(tracks)

    for track in tracks.values():
        for dep in track.builds_on_tracks:
            if dep not in tracks:
                errors.append(f"Track '{track.id}' builds_on_tracks unknown track '{dep}'")

    _detect_dag_cycles(
        {tid: t.builds_on_tracks for tid, t in tracks.items()},
        label="Track",
        errors=errors,
    )

    # 4. Projects & Exercises
    projects_dir = content_dir / "projects"
    projects: dict[str, Project] = {}
    code_files_to_check: list[Path] = []

    if not projects_dir.is_dir():
        errors.append(f"Missing projects directory: {projects_dir}")
    else:
        project_dirs = sorted([p for p in projects_dir.iterdir() if p.is_dir()])
        referenced_by_tracks = {
            pid: tid for tid, tr in tracks.items() for pid in tr.projects
        }

        for proj_dir in project_dirs:
            proj_yaml = proj_dir / "project.yaml"
            overview_md = proj_dir / "overview.md"
            if not proj_yaml.is_file():
                errors.append(f"Missing project.yaml in {proj_dir}")
                continue
            if not overview_md.is_file() or not overview_md.read_text(encoding="utf-8").strip():
                errors.append(f"Missing or empty overview.md in {proj_dir}")
            else:
                _check_prose_guards(overview_md, errors)

            _check_prose_guards(proj_yaml, errors)
            try:
                project = Project.model_validate(_load_yaml(proj_yaml))
            except (ValidationError, yaml.YAMLError) as exc:
                errors.append(f"Invalid project {proj_yaml}: {exc}")
                continue

            if project.id != proj_dir.name:
                errors.append(f"Project id '{project.id}' does not match directory '{proj_dir.name}'")
            if project.track_id not in tracks:
                errors.append(f"Project '{project.id}' references unknown track_id '{project.track_id}'")
            elif tracks[project.track_id].status != "active":
                errors.append(
                    f"Project '{project.id}' belongs to non-active track '{project.track_id}'"
                )
            elif project.id not in tracks[project.track_id].projects:
                errors.append(
                    f"Orphan project '{project.id}' not listed in track '{project.track_id}' projects"
                )
            if project.id not in referenced_by_tracks:
                errors.append(f"Orphan project directory '{proj_dir.name}' is not listed by any track")

            projects[project.id] = project

            # Exercises under this project
            exercises_dir = proj_dir / "exercises"
            if not exercises_dir.is_dir():
                errors.append(f"Missing exercises/ directory in {proj_dir}")
                continue

            actual_ex_dirs = {d.name: d for d in sorted(exercises_dir.iterdir()) if d.is_dir()}
            declared_ex = set(project.exercises)
            for orphan_ex in sorted(set(actual_ex_dirs) - declared_ex):
                errors.append(
                    f"Orphan exercise directory '{orphan_ex}' in project '{project.id}' not listed in project.yaml"
                )
            for missing_ex in sorted(declared_ex - set(actual_ex_dirs)):
                errors.append(
                    f"Project '{project.id}' lists missing exercise directory '{missing_ex}'"
                )

            loaded_exercises: list[Exercise] = []
            for ex_slug in project.exercises:
                ex_dir = actual_ex_dirs.get(ex_slug)
                if ex_dir is None:
                    continue
                ex_yaml = ex_dir / "exercise.yaml"
                prompt_md = ex_dir / "prompt.md"
                if not ex_yaml.is_file():
                    errors.append(f"Missing exercise.yaml in {ex_dir}")
                    continue
                if not prompt_md.is_file() or not prompt_md.read_text(encoding="utf-8").strip():
                    errors.append(f"Missing or empty prompt.md in {ex_dir}")
                else:
                    _check_prose_guards(prompt_md, errors)

                _check_prose_guards(ex_yaml, errors)
                try:
                    ex = Exercise.model_validate(_load_yaml(ex_yaml))
                except (ValidationError, yaml.YAMLError) as exc:
                    errors.append(f"Invalid exercise {ex_yaml}: {exc}")
                    continue

                expected_id = f"{project.id}/{ex_slug}"
                if ex.id != expected_id:
                    errors.append(f"Exercise id '{ex.id}' must equal '{expected_id}'")
                if ex.slug != ex_slug:
                    errors.append(f"Exercise slug '{ex.slug}' must equal directory '{ex_slug}'")
                if ex.stage != project.stage:
                    errors.append(
                        f"Exercise '{ex.id}' stage '{ex.stage}' must match parent project "
                        f"'{project.id}' stage '{project.stage}'"
                    )
                for cid in ex.concepts:
                    if cid not in concepts:
                        errors.append(
                            f"Exercise '{ex.id}' references unknown concept '{cid}'"
                        )

                starter_dir = ex_dir / "starter"
                tests_dir = ex_dir / "tests"
                for rel in ex.starter_files:
                    if ".." in Path(rel).parts:
                        errors.append(f"Invalid starter file path '{rel}' in {ex.id}")
                    elif not (starter_dir / rel).is_file():
                        errors.append(f"Missing starter file '{starter_dir / rel}' in {ex.id}")
                for rel in ex.test_files:
                    if ".." in Path(rel).parts:
                        errors.append(f"Invalid test file path '{rel}' in {ex.id}")
                    elif not (tests_dir / rel).is_file():
                        errors.append(f"Missing test file '{tests_dir / rel}' in {ex.id}")

                if starter_dir.is_dir():
                    code_files_to_check.extend(
                        p for p in starter_dir.rglob("*") if p.is_file()
                    )
                if tests_dir.is_dir():
                    code_files_to_check.extend(
                        p for p in tests_dir.rglob("*") if p.is_file()
                    )

                loaded_exercises.append(ex)

            if loaded_exercises and len(loaded_exercises) == len(project.exercises):
                orders = sorted(ex.order for ex in loaded_exercises)
                expected_orders = list(range(1, len(loaded_exercises) + 1))
                if orders != expected_orders:
                    errors.append(
                        f"Project '{project.id}' exercise order numbers must be sequential {expected_orders}, got {orders}"
                    )
            stats["exercises"] += len(loaded_exercises)

        stats["projects"] = len(projects)

        # Track -> project existence, beginner entry & stage ordering checks
        for track in tracks.values():
            track_projs: list[Project] = []
            for pid in track.projects:
                if pid not in projects:
                    errors.append(f"Track '{track.id}' references missing project '{pid}'")
                else:
                    track_projs.append(projects[pid])

            if track.status == "active" and track_projs:
                beginner_projs = [p for p in track_projs if p.stage == "beginner"]
                if not beginner_projs:
                    errors.append(
                        f"Active track '{track.id}' must contain at least one 'beginner' project"
                    )
                if track.number != "00":
                    for bp in beginner_projs:
                        if bp.builds_on:
                            errors.append(
                                f"Stage 1 Beginner starter project '{bp.id}' in track '{track.id}' "
                                "must have builds_on: []"
                            )
                prev_rank = 0
                for p in track_projs:
                    rank = STAGE_RANK[p.stage]
                    if rank < prev_rank:
                        errors.append(
                            f"Track '{track.id}' projects list must order beginner projects before "
                            f"intermediate/advanced (found '{p.id}' with stage '{p.stage}' out of order)"
                        )
                        break
                    prev_rank = rank

        # Project builds_on integrity + stage monotonicity + DAG cycle detection
        for project in projects.values():
            proj_rank = STAGE_RANK[project.stage]
            for dep in project.builds_on:
                if dep not in projects:
                    errors.append(f"Project '{project.id}' builds_on unknown project '{dep}'")
                else:
                    dep_proj = projects[dep]
                    if STAGE_RANK[dep_proj.stage] > proj_rank:
                        errors.append(
                            f"Project '{project.id}' (stage '{project.stage}') cannot build on "
                            f"higher-stage project '{dep}' (stage '{dep_proj.stage}')"
                        )

        _detect_dag_cycles(
            {pid: p.builds_on for pid, p in projects.items()},
            label="Project",
            errors=errors,
        )

    stats["code_files"] = len(code_files_to_check)
    _check_code_syntax(code_files_to_check, repo_root, errors)

    return len(errors) == 0, errors, stats


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Validate ShipMap curriculum content.")
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=repo_root / "content",
        help="Path to the content/ directory (default: <repo>/content)",
    )
    args = parser.parse_args()

    ok, errors, stats = validate_content(args.content_dir.resolve(), repo_root)
    if not ok:
        print(f"Content validation FAILED ({len(errors)} error(s)):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        "Content validation PASSED: "
        f"{stats['tracks']} tracks, {stats['projects']} projects, "
        f"{stats['exercises']} exercises, {stats['concepts']} concepts, "
        f"{stats['sources']} sources, {stats['code_files']} starter/test files syntax-checked."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
