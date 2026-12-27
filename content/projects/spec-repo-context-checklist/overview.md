# Spec-First Repo Context Bundle & Diff Checklist

Reliable AI-first coding starts with disciplined inputs and strict boundaries. Before letting any coding assistant or automation script propose changes, engineers package the right repository context, write verifiable acceptance criteria, and check every resulting patch against declared file boundaries.

## What You Will Build

1. **Deterministic Repo Context Bundler (`01-deterministic-repo-file-tree`)**: Traverse a repository directory in lexicographical POSIX path order while pruning noisy build folders, secrets like `.env`, and honoring byte budgets.
2. **Spec Acceptance Checklist Parser (`02-spec-acceptance-checklist-parser`)**: Parse structured Markdown specifications (`## Target Files`, `## Invariants`, `## Verification`) into machine-checkable checklists and evaluate test command results.
3. **Unified Diff Scope Checker (`03-unified-diff-scope-checker`)**: Parse git unified diff headers (`--- a/...`, `+++ b/...`, renames, and deletions) to verify every touched file stays inside allowed patterns and never modifies protected tests.

## Why It Matters

Unstructured prompts with half-baked diffs cause silent regressions, leaked credentials, and tampered test assertions. These three foundational guardrails power every production Spec-to-PR pipeline.
