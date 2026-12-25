# Schema-Validated Extraction & Targeted Retry Repair

Implement a structured output extractor that strips Markdown fences, validates against a strict Pydantic v2 model, and feeds field-level validation errors back into bounded retry turns.

## Expected Behavior

- `extract_json_payload(raw_text)` strips optional ` ```json ... ``` ` or ` ``` ... ``` ` fences and parses the JSON object via `json.loads`.
- `extract_structured(completion_fn, prompt, model_cls, *, max_retries=2)`:
  - Calls `completion_fn(messages)` starting with `[{"role": "user", "content": prompt}]`.
  - Validates parsed JSON with `model_cls.model_validate(payload)`.
  - On `json.JSONDecodeError` or `pydantic.ValidationError`, appends the model's invalid output and a concise error-repair user message containing the exact error details, then retries up to `max_retries` additional attempts.
  - Raises `ExtractionFailedError` if all attempts fail.
