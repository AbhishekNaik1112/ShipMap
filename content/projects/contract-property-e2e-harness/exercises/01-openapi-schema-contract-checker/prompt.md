# OpenAPI 3.1 Schema & Contract Drift Checker (Python)

Implement a recursive OpenAPI 3.1 response contract validator in pure Python stdlib.

## Expected Behavior

- `validate_schema_value(value, schema, components=None, path="$") -> list[str]`:
  - Resolves `$ref` strings of the form `"#/components/schemas/<Name>"` against `components` (if missing, returns a violation mentioning `path` and the ref).
  - Enforces `type`: `"string"`, `"integer"` (must be `int` and **not** `bool`), `"number"` (`int`/`float` and **not** `bool`), `"boolean"`, `"array"`, `"object"`, `"null"`.
  - Enforces `enum`, `minLength`/`maxLength` on strings, `minimum`/`maximum` on numbers, `minItems`/`items` on arrays, and `required`, `properties`, and `additionalProperties: False` on objects.
  - Returns a list of violation descriptions (empty list means valid).
- `verify_response_contract(spec, *, method, path, status_code, content_type, body) -> ContractCheckResult`:
  - Checks `spec["paths"][path][method.lower()]` and response entry `str(status_code)` (falling back to `"default"` if exact status key is absent).
  - Normalizes `content_type` (e.g. `"application/json; charset=utf-8"` -> `"application/json"`) and verifies it exists in `response_spec["content"]`.
  - Validates `body` against the media type's `schema` using `spec.get("components", {}).get("schemas", {})`.
  - Returns `ContractCheckResult(ok=len(violations) == 0, violations=violations)`.
