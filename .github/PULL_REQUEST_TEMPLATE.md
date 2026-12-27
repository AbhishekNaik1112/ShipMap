## Summary

<!-- Briefly describe what this PR adds or fixes (e.g., new project, exercise, concept/source update, CLI fix, or UI improvement). -->

## Change Type

- [ ] Database schema / CI fixture (`infra/d1/`)
- [ ] Tier 3 CLI (`packages/cli/`)
- [ ] Web workbench / UI (`apps/web/`)
- [ ] FastAPI backend (`apps/api/`)
- [ ] Tooling, tokens, CI, or documentation

## Curriculum & Source Vetting Checklist (Required for DB / `/admin` / Fixture PRs)

- [ ] Follows the 4-tier hierarchy (`Track` -> `Project` -> `Exercise` -> `Concept`) + 4-stage progression (`first_principles`, `beginner`, `intermediate`, `advanced`), strictly within applied software / AI / QA / SRE scope.
- [ ] Every source citation is a real human-authored work with an `https://` URL (and valid ISBN-10/13 + publisher for `type: book`). Zero synthetic citations or hosted copyrighted PDFs.
- [ ] Every concept includes a crisp 40–650 char definition and **3** diagnostic quiz items (`expected_answer`, `explanation`, `common_misconception`).
- [ ] Zero placeholder markers (`TBD`, `FIXME`, `TODO`, `lorem ipsum`, `coming soon`), zero AI tutor chat features, and zero content/styling copied from external roadmap sites.
- [ ] Starter files fail deliberately without syntax errors, and a reference solution was verified locally with `shipmap verify`.

## Verification Commands Run

- [ ] `python scripts/build_tokens.py --check` & `python scripts/contrast_check.py` (for token/UI PRs)
- [ ] `node --test scripts/test_curriculum_cache.mjs && node --test scripts/test_batch_b_security.mjs`
- [ ] `pytest tests/test_tokens.py tests/test_api.py tests/test_cli.py`
- [ ] `npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web run build`
- [ ] `npx --no-install impeccable detect --sarif apps/web/src/` (0 P0/P1 findings)
- [ ] `pytest tests/test_browser.py`

## License Confirmation

- [ ] I confirm that curriculum/schema additions are contributed under **CC BY 4.0** and platform code contributions are contributed under the **MIT License**.
