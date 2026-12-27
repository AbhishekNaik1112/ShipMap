# Delimited Prompt Template Renderer & Breakout Escaping

Implement `sanitize_delimited_text` and `render_structured_prompt` in `starter/prompt_renderer.py` to separate system rules from untrusted user data safely.

## Expected Behavior

- `sanitize_delimited_text(text, tag)`:
  - Escapes any `<tag...>` or `</tag...>` HTML/XML-like tag matching `tag` (case-insensitive, word boundary after `tag`) by replacing its outer `<` and `>` with `&lt;` and `&gt;`.
- `render_structured_prompt(system_instruction, user_template, variables, *, max_var_chars=2000)`:
  - Raises `ValueError` if `system_instruction.strip()` is empty.
  - Finds `{var_name}` placeholders in `user_template` (matching `[a-zA-Z_][a-zA-Z0-9_]*`).
  - For each placeholder, requires `var_name` in `variables` (else `ValueError`), value is a `str` with `len(value) <= max_var_chars` (else `ValueError`), sanitizes it against `"user_data"` tag breakout, and wraps it as `<user_data name="{var_name}">{escaped_value}</user_data>`.
  - Performs substitution in a single `re.sub` pass so `{...}` inside a variable's value is never re-interpreted.
  - Returns `[{"role": "system", "content": system_instruction.strip()}, {"role": "user", "content": rendered_user}]`.
