"""Tests for unified diff policy and assertion-tamper auditor."""

from __future__ import annotations

from diff_auditor import audit_patch

CLEAN_SRC_PATCH = """--- a/src/calc.py
+++ b/src/calc.py
@@ -1,2 +1,2 @@
 def add(a, b):
-    return a - b
+    return a + b
"""

TAMPER_TEST_PATCH = """--- a/tests/test_calc.py
+++ b/tests/test_calc.py
@@ -1,3 +1,3 @@
+@pytest.mark.skip(reason="flaky")
 def test_add():
-    assert add(2, 3) == 5
+    pass
"""


def test_clean_source_patch_is_approved() -> None:
    res = audit_patch(CLEAN_SRC_PATCH)
    assert res.approved is True
    assert res.touched_files == ("src/calc.py",)
    assert res.violations == ()


def test_tampering_with_tests_is_blocked() -> None:
    res = audit_patch(TAMPER_TEST_PATCH, allow_test_edits=False)
    assert res.approved is False
    assert any("tests/test_calc.py" in v for v in res.violations)

    res_allowed = audit_patch(TAMPER_TEST_PATCH, allow_test_edits=True)
    assert res_allowed.approved is False
    assert len(res_allowed.violations) >= 1
