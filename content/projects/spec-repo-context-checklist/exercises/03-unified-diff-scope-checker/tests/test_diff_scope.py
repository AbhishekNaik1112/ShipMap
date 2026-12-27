"""Contract tests for unified diff scope boundary checker."""

from __future__ import annotations

import pytest

from diff_scope import check_diff_scope, extract_diff_paths

MULTI_DIFF = """diff --git a/src/cache.py b/src/cache.py
index 1111111..2222222 100644
--- a/src/cache.py
+++ b/src/cache.py
@@ -1,2 +1,3 @@
 def get():
-    return None
+    return 1
diff --git a/src/new_helper.py b/src/new_helper.py
new file mode 100644
--- /dev/null
+++ b/src/new_helper.py
@@ -0,0 +1 @@
+VALUE = 42
diff --git a/tests/test_cache.py b/tests/test_cache.py
deleted file mode 100644
--- a/tests/test_cache.py
+++ /dev/null
@@ -1 +0,0 @@
-assert True
"""

RENAME_DIFF = """diff --git a/src/old_name.py b/src/new_name.py
similarity index 100%
rename from src/old_name.py
rename to src/new_name.py
"""


def test_extracts_modified_added_deleted_and_renamed_paths() -> None:
    records = extract_diff_paths(MULTI_DIFF)
    assert records == [
        {"old_path": "src/cache.py", "new_path": "src/cache.py", "change_type": "modified"},
        {"old_path": None, "new_path": "src/new_helper.py", "change_type": "added"},
        {"old_path": "tests/test_cache.py", "new_path": None, "change_type": "deleted"},
    ]

    renamed = extract_diff_paths(RENAME_DIFF)
    assert renamed == [
        {"old_path": "src/old_name.py", "new_path": "src/new_name.py", "change_type": "renamed"}
    ]


def test_check_diff_scope_flags_out_of_scope_and_protected_deletions() -> None:
    res = check_diff_scope(
        MULTI_DIFF,
        allowed_patterns=["src/*.py"],
        protected_patterns=["tests/*"],
    )
    assert res["in_scope"] is False
    assert res["touched_paths"] == [
        "src/cache.py",
        "src/new_helper.py",
        "tests/test_cache.py",
    ]
    assert res["out_of_scope_paths"] == ["tests/test_cache.py"]
    assert res["protected_violations"] == ["tests/test_cache.py"]


def test_check_diff_scope_passes_when_all_paths_allowed() -> None:
    ok_diff = """diff --git a/src/cache.py b/src/cache.py
--- a/src/cache.py
+++ b/src/cache.py
@@ -1 +1 @@
-x = 1
+x = 2
"""
    res = check_diff_scope(
        ok_diff,
        allowed_patterns=["src/*.py"],
        protected_patterns=["tests/*"],
    )
    assert res == {
        "in_scope": True,
        "touched_paths": ["src/cache.py"],
        "out_of_scope_paths": [],
        "protected_violations": [],
    }


def test_rejects_empty_diff_and_traversal_paths() -> None:
    with pytest.raises(ValueError):
        extract_diff_paths("   \n")

    traversal_diff = """diff --git a/../evil.py b/../evil.py
--- a/../evil.py
+++ b/../evil.py
@@ -1 +1 @@
-a
+b
"""
    with pytest.raises(ValueError):
        extract_diff_paths(traversal_diff)
