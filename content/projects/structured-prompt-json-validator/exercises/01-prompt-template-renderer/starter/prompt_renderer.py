"""Injection-resistant prompt template renderer separating system and user data."""

from __future__ import annotations

import re

PLACEHOLDER_RE = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")


def sanitize_delimited_text(text: str, tag: str) -> str:
    """Neutralize opening or closing <tag> markers inside untrusted text."""
    raise NotImplementedError("Implement sanitize_delimited_text")


def render_structured_prompt(
    system_instruction: str,
    user_template: str,
    variables: dict[str, str],
    *,
    max_var_chars: int = 2000,
) -> list[dict[str, str]]:
    """Render separated system and user messages with escaped <user_data> blocks."""
    raise NotImplementedError("Implement render_structured_prompt")
