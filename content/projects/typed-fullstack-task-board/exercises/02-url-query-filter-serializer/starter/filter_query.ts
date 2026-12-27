export type FilterStatus = "all" | "todo" | "in_progress" | "done";
export type FilterPriority = "all" | "low" | "medium" | "high";
export type FilterSort = "updated_desc" | "priority_desc" | "title_asc";

export interface BoardFilterState {
  q: string;
  status: FilterStatus;
  priority: FilterPriority;
  sort: FilterSort;
  page: number;
}

export interface FilterableTask {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "done";
  priority: "low" | "medium" | "high";
  updatedAt: number;
}

export const DEFAULT_BOARD_FILTER: BoardFilterState = {
  q: "",
  status: "all",
  priority: "all",
  sort: "updated_desc",
  page: 1,
};

export function parseFilterQuery(queryString: string): BoardFilterState {
  void queryString;
  throw new Error("Implement parseFilterQuery");
}

export function serializeFilterQuery(state: Partial<BoardFilterState>): string {
  void state;
  throw new Error("Implement serializeFilterQuery");
}

export function applyBoardFilters<T extends FilterableTask>(
  items: readonly T[],
  state: BoardFilterState
): T[] {
  void items;
  void state;
  throw new Error("Implement applyBoardFilters");
}
