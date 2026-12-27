# URL Query Filter Parser, Serializer & Deterministic Sorter

Implement `parseFilterQuery`, `serializeFilterQuery`, and `applyBoardFilters` in `starter/filter_query.ts`.

## Expected Behavior

- `DEFAULT_BOARD_FILTER = { q: "", status: "all", priority: "all", sort: "updated_desc", page: 1 }`.
- `parseFilterQuery(queryString)`:
  - Accepts `""`, `"?..."`, or `"q=..."` and parses via `URLSearchParams`.
  - `q`: trimmed string (default `""`).
  - `status`: allowlist `"all" | "todo" | "in_progress" | "done"`, fallback `"all"`.
  - `priority`: allowlist `"all" | "low" | "medium" | "high"`, fallback `"all"`.
  - `sort`: allowlist `"updated_desc" | "priority_desc" | "title_asc"`, fallback `"updated_desc"`.
  - `page`: parsed base-10 integer clamped to `>= 1` (fallback `1` if invalid or `< 1`).
- `serializeFilterQuery(state)`:
  - Merges partial `state` with `DEFAULT_BOARD_FILTER` (trimming `q` and normalizing `page < 1` to `1`).
  - Includes only non-default parameters, ordered alphabetically by key (`page`, `priority`, `q`, `sort`, `status`).
  - Returns `""` if all fields match defaults, otherwise `"?<encoded>"`.
- `applyBoardFilters(items, state)`:
  - Filters `items` (without mutating input) by:
    - `q`: case-insensitive substring match against `item.title` (when `q !== ""`).
    - `status`: exact match when `state.status !== "all"`.
    - `priority`: exact match when `state.priority !== "all"`.
  - Sorts matches by `state.sort` (`updated_desc`: descending `updatedAt`; `priority_desc`: `high > medium > low`; `title_asc`: `localeCompare` ascending), breaking ties by `id` ascending.
