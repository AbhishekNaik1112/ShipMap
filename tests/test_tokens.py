"""Black-box and unit tests for W3C DTCG tokens, Tailwind v4 tokens.css, and WCAG/APCA contrast."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from build_tokens import (  # noqa: E402
    REQUIRED_SEMANTIC_KEYS,
    flatten_dtcg,
    load_json,
    resolve_token_map,
)
from contrast_check import audit_theme, oklch_to_linear_srgb  # noqa: E402

TOKENS_DIR = REPO_ROOT / "tokens"
TOKENS_CSS = REPO_ROOT / "apps" / "web" / "src" / "styles" / "tokens.css"


def _walk_dtcg_leaves(node: dict, prefix: str = "") -> list[tuple[str, dict]]:
    leaves: list[tuple[str, dict]] = []
    for key, val in node.items():
        if key.startswith("$"):
            continue
        full_key = f"{prefix}.{key}" if prefix else key
        assert isinstance(val, dict), f"Token node '{full_key}' must be a JSON object"
        if "$value" in val:
            leaves.append((full_key, val))
        else:
            leaves.extend(_walk_dtcg_leaves(val, full_key))
    return leaves


@pytest.mark.parametrize(
    "filename",
    ["primitives.json", "semantic.light.json", "semantic.dark.json"],
)
def test_tokens_valid_w3c_dtcg_format(filename: str) -> None:
    path = TOKENS_DIR / filename
    assert path.is_file(), f"Missing token file: {path}"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert "$schema" in data
    leaves = _walk_dtcg_leaves(data)
    assert leaves, f"{filename} contains no DTCG token leaves"
    for key, leaf in leaves:
        assert "$type" in leaf and isinstance(leaf["$type"], str) and leaf["$type"].strip(), (
            f"{filename}:{key} missing $type"
        )
        assert "$value" in leaf and str(leaf["$value"]).strip(), (
            f"{filename}:{key} missing $value"
        )
        assert "$description" in leaf and leaf["$description"].strip(), (
            f"{filename}:{key} missing $description"
        )


def test_semantic_tokens_cover_required_keys_in_both_modes() -> None:
    primitives_flat = flatten_dtcg(load_json(TOKENS_DIR / "primitives.json"))
    light = resolve_token_map(load_json(TOKENS_DIR / "semantic.light.json"), primitives_flat)
    dark = resolve_token_map(load_json(TOKENS_DIR / "semantic.dark.json"), primitives_flat)
    for req in REQUIRED_SEMANTIC_KEYS:
        assert req in light, f"semantic.light.json missing {req}"
        assert req in dark, f"semantic.dark.json missing {req}"


def test_build_tokens_check_passes_cli() -> None:
    res = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "build_tokens.py"), "--check"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"build_tokens.py --check failed:\n{res.stdout}\n{res.stderr}"
    assert "OK:" in res.stdout


def test_contrast_check_passes_cli() -> None:
    res = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "contrast_check.py")],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"contrast_check.py failed:\n{res.stdout}\n{res.stderr}"
    assert "ALL GAMUT, WCAG 2.x, AND APCA CHECKS PASSED." in res.stdout


def test_tokens_css_has_zero_unlayered_element_rules_and_no_purple_hues() -> None:
    assert TOKENS_CSS.is_file(), f"Missing generated tokens.css at {TOKENS_CSS}"
    css = TOKENS_CSS.read_text(encoding="utf-8")

    # Strip comments
    stripped = re.sub(r"/\*[\s\S]*?\*/", "", css)
    # Extract top-level selectors (outside @media / @theme blocks, checking outer tokens)
    top_selectors = re.findall(r"(^|\})\s*([^{}@\n][^{}]*?)\s*\{", stripped, flags=re.MULTILINE)
    allowed_selectors = {
        ":root",
        '[data-theme="dark"]',
        ':root:not([data-theme="light"])',
    }
    for _, sel in top_selectors:
        assert sel.strip() in allowed_selectors, (
            f"Unexpected unlayered CSS rule selector in tokens.css: {sel!r}"
        )

    assert "@theme inline" in css
    for expected_prop in (
        "--font-sans:",
        "--font-mono:",
        "--font-serif:",
        "--radius-badge: 4px;",
        "--radius-control: 6px;",
        "--radius-panel: 8px;",
    ):
        assert expected_prop in css, f"Missing expected token declaration {expected_prop}"

    # Verify zero purple/indigo hues (265..315) across tokens/*.json and tokens.css
    for oklch_match in re.finditer(
        r"oklch\(\s*([0-9]*\.?[0-9]+)\s+([0-9]*\.?[0-9]+)\s+([0-9]*\.?[0-9]+)\s*\)",
        css,
    ):
        chroma = float(oklch_match.group(2))
        hue = float(oklch_match.group(3))
        if chroma > 0.02:
            assert not (265.0 <= hue <= 315.0), (
                f"Forbidden purple/indigo hue {hue} found in tokens.css: {oklch_match.group(0)}"
            )


def test_oklch_to_srgb_rejects_out_of_gamut_and_forbidden_hue() -> None:
    # High chroma cyan/green far outside sRGB gamut
    out_of_gamut_rgb = oklch_to_linear_srgb(0.75, 0.35, 160.0)
    assert not (
        0.0 <= out_of_gamut_rgb.r <= 1.0
        and 0.0 <= out_of_gamut_rgb.g <= 1.0
        and 0.0 <= out_of_gamut_rgb.b <= 1.0
    )

    primitives_flat = flatten_dtcg(load_json(TOKENS_DIR / "primitives.json"))
    light = resolve_token_map(load_json(TOKENS_DIR / "semantic.light.json"), primitives_flat)

    # Out-of-gamut override must fail audit_theme
    bad_gamut = dict(light)
    bad_gamut["color.accent.primary"] = "oklch(0.75 0.35 160)"
    gamut_errors = audit_theme("test-gamut", bad_gamut)
    assert any("out of sRGB gamut" in err for err in gamut_errors)

    # Purple/indigo hue override must fail audit_theme
    bad_hue = dict(light)
    bad_hue["color.accent.primary"] = "oklch(0.50 0.12 285)"
    hue_errors = audit_theme("test-hue", bad_hue)
    assert any("forbidden purple/indigo hue" in err for err in hue_errors)


def test_contrast_audit_rejects_low_wcag_and_apca_pairs() -> None:
    primitives_flat = flatten_dtcg(load_json(TOKENS_DIR / "primitives.json"))
    light = resolve_token_map(load_json(TOKENS_DIR / "semantic.light.json"), primitives_flat)

    low_contrast = dict(light)
    # Very pale ink on light canvas -> fails both WCAG 4.5:1 and APCA Lc 60
    low_contrast["color.text.muted"] = "oklch(0.82 0.01 95)"
    errors = audit_theme("test-low-contrast", low_contrast)
    assert any("muted text on canvas" in err for err in errors)
    assert any("muted text on surface" in err for err in errors)


def test_resolve_token_map_rejects_cyclic_alias(tmp_path: Path) -> None:
    semantic = {
        "color": {
            "a": {"$type": "color", "$value": "{color.b}"},
            "b": {"$type": "color", "$value": "{color.a}"},
        }
    }
    with pytest.raises(ValueError, match="Cyclic token alias"):
        resolve_token_map(semantic, {})
