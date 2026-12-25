#!/usr/bin/env python3
"""Verify OKLCH sRGB gamut bounds, WCAG 2.x contrast, and APCA Lc across light/dark tokens."""

from __future__ import annotations

import math
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from build_tokens import TOKENS_DIR, flatten_dtcg, load_json, resolve_token_map

OKLCH_RE = re.compile(
    r"^oklch\(\s*([0-9]*\.?[0-9]+)\s+([0-9]*\.?[0-9]+)\s+([0-9]*\.?[0-9]+)\s*\)$"
)

# Pairs: (fg_key, bg_key, min_wcag, min_apca_lc, role_label)
CONTRAST_PAIRS: list[tuple[str, str, float, float, str]] = [
    ("color.text.primary", "color.bg.canvas", 4.5, 60.0, "body text on canvas"),
    ("color.text.primary", "color.bg.surface", 4.5, 60.0, "body text on surface"),
    ("color.text.primary", "color.bg.subtle", 4.5, 60.0, "body text on subtle"),
    ("color.text.secondary", "color.bg.canvas", 4.5, 60.0, "secondary text on canvas"),
    ("color.text.secondary", "color.bg.surface", 4.5, 60.0, "secondary text on surface"),
    ("color.text.muted", "color.bg.canvas", 4.5, 60.0, "muted text on canvas"),
    ("color.text.muted", "color.bg.surface", 4.5, 60.0, "muted text on surface"),
    ("color.accent.ink", "color.accent.primary", 4.5, 60.0, "accent ink on accent button"),
    ("color.accent.primary", "color.bg.canvas", 4.5, 60.0, "accent text/icon on canvas"),
    ("color.accent.primary", "color.bg.surface", 4.5, 60.0, "accent text/icon on surface"),
    ("color.accent.primary", "color.accent.subtle", 3.0, 45.0, "accent on accent subtle"),
    ("color.text.primary", "color.accent.subtle", 4.5, 60.0, "primary text on accent subtle"),
    ("color.status.pass", "color.bg.canvas", 3.0, 45.0, "pass status on canvas"),
    ("color.status.pass", "color.bg.surface", 3.0, 45.0, "pass status on surface"),
    ("color.status.warn", "color.bg.canvas", 3.0, 45.0, "warn status on canvas"),
    ("color.status.warn", "color.bg.surface", 3.0, 45.0, "warn status on surface"),
    ("color.status.fail", "color.bg.canvas", 3.0, 45.0, "fail status on canvas"),
    ("color.status.fail", "color.bg.surface", 3.0, 45.0, "fail status on surface"),
    ("color.focus.ring", "color.bg.canvas", 3.0, 45.0, "focus ring on canvas"),
]


@dataclass(frozen=True)
class LinearRGB:
    r: float
    g: float
    b: float


def parse_oklch(value: str) -> tuple[float, float, float]:
    match = OKLCH_RE.match(value.strip())
    if not match:
        raise ValueError(f"Expected oklch(L C h), got: {value!r}")
    return float(match.group(1)), float(match.group(2)), float(match.group(3))


def oklch_to_linear_srgb(L: float, C: float, h_deg: float) -> LinearRGB:
    h_rad = math.radians(h_deg)
    a = C * math.cos(h_rad)
    b = C * math.sin(h_rad)

    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b

    l = l_ ** 3
    m = m_ ** 3
    s = s_ ** 3

    r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    b_lin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return LinearRGB(r, g, b_lin)


def linear_to_srgb_channel(c: float) -> float:
    c = min(1.0, max(0.0, c))
    if c <= 0.0031308:
        return 12.92 * c
    return 1.055 * (c ** (1.0 / 2.4)) - 0.055


def wcag_luminance(rgb: LinearRGB) -> float:
    return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b


def wcag_contrast(fg: LinearRGB, bg: LinearRGB) -> float:
    y1 = wcag_luminance(fg)
    y2 = wcag_luminance(bg)
    lighter = max(y1, y2)
    darker = min(y1, y2)
    return (lighter + 0.05) / (darker + 0.05)


def apca_lc(fg: LinearRGB, bg: LinearRGB) -> float:
    """Compute APCA-W3 (0.0.98G-4g) Lc value."""

    def y_apca(rgb: LinearRGB) -> float:
        rs = linear_to_srgb_channel(rgb.r)
        gs = linear_to_srgb_channel(rgb.g)
        bs = linear_to_srgb_channel(rgb.b)
        y = 0.2126729 * (rs ** 2.4) + 0.7151522 * (gs ** 2.4) + 0.0721750 * (bs ** 2.4)
        if y < 0.022:
            y += (0.022 - y) ** 1.414
        return y

    y_txt = y_apca(fg)
    y_bg = y_apca(bg)
    if abs(y_bg - y_txt) < 0.0005:
        return 0.0

    if y_bg > y_txt:
        sapc = (y_bg ** 0.56 - y_txt ** 0.57) * 1.14
        return 0.0 if sapc < 0.1 else (sapc - 0.027) * 100.0
    else:
        sapc = (y_bg ** 0.65 - y_txt ** 0.62) * 1.14
        return 0.0 if sapc > -0.1 else (sapc + 0.027) * 100.0


def audit_theme(theme_name: str, tokens: dict[str, str]) -> list[str]:
    errors: list[str] = []
    parsed_rgb: dict[str, LinearRGB] = {}

    for key, val in sorted(tokens.items()):
        L, C, h = parse_oklch(val)
        if C > 0.02 and 265.0 <= h <= 315.0:
            errors.append(
                f"[{theme_name}] {key}={val} uses forbidden purple/indigo hue ({h:.1f})"
            )
        rgb = oklch_to_linear_srgb(L, C, h)
        if not (0.0 <= rgb.r <= 1.0 and 0.0 <= rgb.g <= 1.0 and 0.0 <= rgb.b <= 1.0):
            errors.append(
                f"[{theme_name}] {key}={val} is out of sRGB gamut: "
                f"r={rgb.r:.5f}, g={rgb.g:.5f}, b={rgb.b:.5f}"
            )
        parsed_rgb[key] = rgb

    print(f"=== Contrast Audit ({theme_name}) ===")
    for fg_key, bg_key, min_wcag, min_apca, label in CONTRAST_PAIRS:
        fg_rgb = parsed_rgb[fg_key]
        bg_rgb = parsed_rgb[bg_key]
        ratio = wcag_contrast(fg_rgb, bg_rgb)
        lc = abs(apca_lc(fg_rgb, bg_rgb))
        ok = ratio >= min_wcag and lc >= min_apca
        status = "PASS" if ok else "FAIL"
        print(
            f"  {status:4} | {label:30} | WCAG {ratio:5.2f}:1 (>={min_wcag:.1f}) | "
            f"APCA Lc {lc:5.1f} (>={min_apca:.0f})"
        )
        if not ok:
            errors.append(
                f"[{theme_name}] {label} ({fg_key} on {bg_key}): "
                f"WCAG={ratio:.2f} (need >={min_wcag:.1f}), APCA Lc={lc:.1f} (need >={min_apca:.0f})"
            )

    return errors


def main() -> int:
    primitives_flat = flatten_dtcg(load_json(TOKENS_DIR / "primitives.json"))
    light = resolve_token_map(load_json(TOKENS_DIR / "semantic.light.json"), primitives_flat)
    dark = resolve_token_map(load_json(TOKENS_DIR / "semantic.dark.json"), primitives_flat)

    errors = audit_theme("light", light) + audit_theme("dark", dark)
    if errors:
        print("\nCONTRAST / GAMUT AUDIT FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\nALL GAMUT, WCAG 2.x, AND APCA CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
