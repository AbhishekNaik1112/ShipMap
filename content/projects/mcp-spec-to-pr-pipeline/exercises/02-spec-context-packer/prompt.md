# Spec-First Context Packer & Token Budgeter

Build a deterministic context bundler in TypeScript that packs specifications, interfaces, and test contracts before optional implementation files under a strict token cap.

## Expected Behavior

- Each `ContextFile` has `{ path: string, role: "spec" | "contract" | "test" | "impl", content: string, relevanceScore?: number }`.
- `estimateTokens(text)` returns `Math.ceil(text.length / 4)`.
- `packContext(files, maxTokens)`:
  - Deduplicates entries by `path`, keeping the higher-priority role (`spec` > `contract` > `test` > `impl`).
  - Pins `spec`, `contract`, and `test` files first (sorted by role priority, then ascending `path`). Raises `Error` if pinned files alone exceed `maxTokens`.
  - Fills remaining `maxTokens` with `impl` files sorted by descending `relevanceScore` and ascending `path`, skipping any file that does not fit.
  - Returns `{ files, totalTokens, droppedPaths }`.
