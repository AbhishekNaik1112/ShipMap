import type { FsrsRating, FsrsState } from "./fsrs";
import type { BackendProgressStatus, FsrsCardRecord } from "./studio-db";

const SESSION_HINT_KEY = "shipmap-has-session";
export const AUTH_CHANGE_EVENT = "shipmap-auth-change";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string = "api_error") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (!raw) return "";
  return raw.trim().replace(/\/+$/, "");
}

export function isApiConfigured(): boolean {
  return getApiBaseUrl().length > 0;
}

export function hasSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSessionHint(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage failures
  }
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function encodePathSegments(pathValue: string): string {
  return pathValue
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      "Cloud API is not configured (NEXT_PUBLIC_API_URL is unset).",
      0,
      "api_unconfigured"
    );
  }

  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 401) {
    setSessionHint(false);
  }

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : {};
    const detail =
      typeof record.detail === "string"
        ? record.detail
        : `Request failed with status ${response.status}`;
    const code =
      typeof record.code === "string" ? record.code : "request_failed";
    throw new ApiError(detail, response.status, code);
  }

  return payload as T;
}

export interface ApiUser {
  id: string;
  username: string;
  github_username?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface GithubOAuthStatus {
  configured: boolean;
  login_url: string | null;
}

export interface ApiWorkspace {
  id: string;
  exercise_id: string;
  files: Record<string, string>;
  active_file_path: string;
  updated_at: string;
}

export interface ApiSnapshot {
  id: string;
  exercise_id: string;
  name: string;
  files: Record<string, string>;
  created_at: string;
}

export interface ApiProgress {
  id?: string;
  exercise_id: string;
  status: BackendProgressStatus;
  checked_rubric_indices: number[];
  last_duration_ms: number | null;
  completed_at: string | null;
  updated_at: string;
}

export interface ApiNote {
  id?: string;
  exercise_id: string;
  project_id: string;
  markdown: string;
  linked_projects_array: string[];
  updated_at: string;
}

export interface ApiFsrsCard {
  id?: string;
  quiz_item_id: string;
  concept_id: string;
  state: FsrsState;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review_at: string | null;
  due_at: string;
  updated_at: string;
}

export interface ApiDiscussion {
  id: string;
  user_id: string;
  author_username?: string;
  author_verified?: boolean;
  exercise_slug: string;
  title: string;
  body: string;
  is_solution_showcase: boolean;
  upvote_count: number;
  viewer_has_upvoted: boolean;
  created_at: string;
  updated_at: string;
}

export function apiFsrsCardToLocal(card: ApiFsrsCard): FsrsCardRecord {
  return {
    quizItemId: card.quiz_item_id,
    conceptId: card.concept_id,
    state: card.state,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    lastReviewAt: card.last_review_at
      ? Date.parse(card.last_review_at)
      : undefined,
    dueAt: Date.parse(card.due_at),
    updatedAt: Date.parse(card.updated_at),
  };
}

export function localFsrsCardToApi(card: FsrsCardRecord) {
  return {
    quiz_item_id: card.quizItemId,
    state: card.state,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays,
    scheduled_days: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    last_review_at:
      card.lastReviewAt !== undefined
        ? new Date(card.lastReviewAt).toISOString()
        : null,
    due_at: new Date(card.dueAt).toISOString(),
    updated_at: new Date(card.updatedAt).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Auth Endpoints
// ---------------------------------------------------------------------------

export async function getAuthMe(): Promise<ApiUser | null> {
  if (!isApiConfigured()) return null;
  try {
    const res = await apiRequest<{ user: ApiUser }>("/api/v1/auth/me", {
      method: "GET",
    });
    setSessionHint(true);
    return res.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function registerAccount(
  username: string,
  password: string
): Promise<ApiUser> {
  const res = await apiRequest<{ user: ApiUser }>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setSessionHint(true);
  return res.user;
}

export async function loginAccount(
  username: string,
  password: string
): Promise<ApiUser> {
  const res = await apiRequest<{ user: ApiUser }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setSessionHint(true);
  return res.user;
}

export async function logoutAccount(): Promise<void> {
  if (!isApiConfigured()) {
    setSessionHint(false);
    return;
  }
  await apiRequest<{ ok: boolean }>("/api/v1/auth/logout", {
    method: "POST",
  });
  setSessionHint(false);
}

export interface ApiAccountExport {
  schema_version: number;
  exported_at: string;
  user: ApiUser;
  progress: ApiProgress[];
  workspaces: ApiWorkspace[];
  snapshots: ApiSnapshot[];
  notes: ApiNote[];
  fsrs_cards: ApiFsrsCard[];
  cli_submissions?: unknown[];
  discussions?: unknown[];
}

export async function exportAccountJson(): Promise<ApiAccountExport> {
  return apiRequest<ApiAccountExport>("/api/v1/auth/export", { method: "GET" });
}

export async function deleteAccount(): Promise<void> {
  await apiRequest<{ deleted: boolean }>("/api/v1/auth/account", {
    method: "DELETE",
  });
  setSessionHint(false);
}

export async function getGithubOAuthStatus(): Promise<GithubOAuthStatus> {
  if (!isApiConfigured()) {
    return { configured: false, login_url: null };
  }
  return apiRequest<GithubOAuthStatus>("/api/v1/auth/github/status", {
    method: "GET",
  });
}

// ---------------------------------------------------------------------------
// Workspace, Snapshots, Progress & Notes Sync
// ---------------------------------------------------------------------------

export async function putWorkspaceRemote(
  exerciseId: string,
  payload: {
    files: Record<string, string>;
    active_file_path: string;
    updated_at: string;
    base_updated_at?: string | null;
  }
): Promise<{
  workspace: ApiWorkspace;
  applied: boolean;
  conflict: boolean;
  conflict_reason: string | null;
}> {
  return apiRequest(
    `/api/v1/me/workspaces/${encodePathSegments(exerciseId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function listSnapshotsRemote(
  exerciseId: string
): Promise<ApiSnapshot[]> {
  const res = await apiRequest<{ snapshots: ApiSnapshot[] }>(
    `/api/v1/me/workspaces/${encodePathSegments(exerciseId)}/snapshots`,
    { method: "GET" }
  );
  return res.snapshots;
}

export async function createSnapshotRemote(
  exerciseId: string,
  payload: {
    name: string;
    files: Record<string, string>;
    created_at: string;
    client_snapshot_id?: string | null;
  }
): Promise<{ snapshot: ApiSnapshot; created: boolean }> {
  return apiRequest(
    `/api/v1/me/workspaces/${encodePathSegments(exerciseId)}/snapshots`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function getProgressListRemote(): Promise<ApiProgress[]> {
  const res = await apiRequest<{ progress: ApiProgress[] }>(
    "/api/v1/me/progress",
    { method: "GET" }
  );
  return res.progress;
}

export async function putProgressRemote(
  exerciseId: string,
  payload: {
    status: BackendProgressStatus;
    checked_rubric_indices: number[];
    last_duration_ms: number | null;
    updated_at: string;
  }
): Promise<{
  progress: ApiProgress;
  applied: boolean;
  conflict: boolean;
}> {
  return apiRequest(
    `/api/v1/me/progress/${encodePathSegments(exerciseId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function searchNotesRemote(q: string = ""): Promise<ApiNote[]> {
  const res = await apiRequest<{ results: ApiNote[] }>(
    `/api/v1/me/notes/search?q=${encodeURIComponent(q)}`,
    { method: "GET" }
  );
  return res.results;
}

export async function putNoteRemote(
  exerciseId: string,
  payload: {
    project_id: string;
    markdown: string;
    updated_at: string;
  }
): Promise<{ note: ApiNote; applied: boolean; conflict: boolean }> {
  return apiRequest(`/api/v1/me/notes/${encodePathSegments(exerciseId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// FSRS Review Endpoints
// ---------------------------------------------------------------------------

export async function getReviewQueueRemote(
  limit: number = 72,
  conceptId?: string
): Promise<{
  total_cards: number;
  due_count: number;
  new_count: number;
  items: Array<{ card: ApiFsrsCard | null; quiz_item_id: string }>;
}> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (conceptId) params.set("concept_id", conceptId);
  return apiRequest(`/api/v1/me/review/queue?${params.toString()}`, {
    method: "GET",
  });
}

export async function postReviewRatingRemote(
  quizItemId: string,
  rating: FsrsRating
): Promise<{ card: ApiFsrsCard }> {
  return apiRequest(`/api/v1/me/review/${encodeURIComponent(quizItemId)}`, {
    method: "POST",
    body: JSON.stringify({ rating }),
  });
}

export async function syncFsrsCardsRemote(
  cards: FsrsCardRecord[]
): Promise<{
  cards: ApiFsrsCard[];
  applied_count: number;
  conflict_count: number;
}> {
  return apiRequest("/api/v1/me/review/sync", {
    method: "POST",
    body: JSON.stringify({
      cards: cards.map(localFsrsCardToApi),
    }),
  });
}

// ---------------------------------------------------------------------------
// Discussion Endpoints
// ---------------------------------------------------------------------------

export async function listDiscussionsRemote(
  exerciseSlug: string,
  showcaseOnly?: boolean
): Promise<ApiDiscussion[]> {
  const qs =
    showcaseOnly !== undefined
      ? `?showcase_only=${showcaseOnly ? "true" : "false"}`
      : "";
  const res = await apiRequest<{ discussions: ApiDiscussion[] }>(
    `/api/v1/exercises/${encodePathSegments(exerciseSlug)}/discussions${qs}`,
    { method: "GET" }
  );
  return res.discussions;
}

export async function createDiscussionRemote(
  exerciseSlug: string,
  payload: {
    title: string;
    body: string;
    is_solution_showcase: boolean;
  }
): Promise<ApiDiscussion> {
  const res = await apiRequest<{ discussion: ApiDiscussion }>(
    `/api/v1/exercises/${encodePathSegments(exerciseSlug)}/discussions`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.discussion;
}

export async function toggleDiscussionUpvoteRemote(
  discussionId: string
): Promise<{ discussion: ApiDiscussion; upvoted: boolean }> {
  return apiRequest(
    `/api/v1/discussions/${encodeURIComponent(discussionId)}/upvote`,
    { method: "POST" }
  );
}
