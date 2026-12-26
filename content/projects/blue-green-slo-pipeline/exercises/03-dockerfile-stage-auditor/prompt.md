# Multi-Stage Dockerfile & Supply-Chain Hardening Auditor (Python)

Implement a static Dockerfile security and multi-stage build auditor in pure Python stdlib.

## Expected Behavior

- `audit_dockerfile(dockerfile_text: str) -> list[AuditFinding]` parses logical lines (joining `\` continuations and skipping `#` comments and blank lines) into build stages and returns `AuditFinding(rule_id, severity, line, message)` sorted by line number:
  - `DF001` (`"error"`): Any `FROM` stage referencing an external base image (not `scratch` and not a previously declared `AS <stage>` alias) that has no `:<tag>` and no `@sha256:` digest, OR uses `:latest`.
  - `DF002` (`"error"`): Single-stage Dockerfile (only 1 `FROM` stage) whose `RUN` instructions install compiler/build tools (`gcc`, `g++`, `build-essential`, `cargo`, `go build`, `pip wheel`).
  - `DF003` (`"error"`): The **final** stage has no `USER` directive, or its last `USER` directive sets `root`, `0`, or `0:0`.
  - `DF004` (`"warning"`): Any stage uses `ADD` instead of `COPY`.
  - `DF005` (`"warning"`): The **final** stage lacks a `HEALTHCHECK` instruction (or uses `HEALTHCHECK NONE`).
- Raises `ValueError` if `dockerfile_text` contains zero `FROM` instructions.
