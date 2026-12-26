import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth0";
import {
  d1Batch,
  d1Execute,
  d1Query,
  isD1Configured,
  type D1Statement,
} from "@/lib/d1-client";
import type { FsrsCardState, FsrsRating, FsrsState } from "@/lib/fsrs";
import {
  applyRateLimitHeaders,
  rateLimitExceededResponse,
  rateLimitSync,
} from "@/lib/rate-limit";
import {
  isValidExerciseId,
  isValidSlug,
  MAX_SYNC_PAYLOAD_BYTES,
  readJsonWithSizeLimit,
  sanitizeMarkdownInput,
  verifyCsrfOrigin,
} from "@/lib/security";

export const dynamic = "force-dynamic";

const VALID_FSRS_STATES = new Set<FsrsState>([
  "new",
  "learning",
  "review",
  "relearning",
]);

const QUIZ_ITEM_ID_RE = /^[a-zA-Z0-9._:/-]{1,160}$/;
const SERVER_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;

interface SyncWorkspaceInput {
  exerciseId: string;
  files: Record<string, string>;
  activeFilePath: string;
  updatedAt: number;
}

interface SyncSnapshotInput {
  serverId?: string;
  exerciseId: string;
  name: string;
  files: Record<string, string>;
  createdAt: number;
}

interface SyncNoteInput {
  exerciseId: string;
  projectId: string;
  markdown: string;
  updatedAt: number;
}

interface SyncFsrsCardInput extends FsrsCardState {
  lastRating?: FsrsRating | null;
}

interface SyncPayloadInput {
  workspaces: SyncWorkspaceInput[];
  snapshots: SyncSnapshotInput[];
  notes: SyncNoteInput[];
  fsrsCards: SyncFsrsCardInput[];
}

interface DbWorkspaceRow {
  exercise_id: string;
  files_json: string;
  active_file_path: string;
  updated_at: number;
}

interface DbSnapshotRow {
  id: string;
  exercise_id: string;
  name: string;
  files_json: string;
  created_at: number;
}

interface DbNoteRow {
  exercise_id: string;
  project_id: string;
  markdown: string;
  updated_at: number;
}

interface DbFsrsRow {
  quiz_item_id: string;
  concept_id: string;
  state: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_rating: number | null;
  last_review_at: number | null;
  due_at: number;
  updated_at: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isSafeRelativeFilePath(filePath: string): boolean {
  if (!filePath || filePath.length > 256) {
    return false;
  }
  if (filePath.includes("\0") || filePath.startsWith("/") || filePath.startsWith("\\")) {
    return false;
  }
  const segments = filePath.split(/[\\/]/);
  return !segments.some((seg) => seg === "..");
}

function validateFilesMap(raw: unknown): Record<string, string> | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const entries = Object.entries(raw);
  if (entries.length > 100) {
    return null;
  }
  const clean: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!isSafeRelativeFilePath(key) || typeof value !== "string") {
      return null;
    }
    clean[key] = value;
  }
  return clean;
}

function isValidNoteKey(exerciseId: string, projectId: string): boolean {
  if (!isValidSlug(projectId)) {
    return false;
  }
  if (exerciseId === `__project__:${projectId}`) {
    return true;
  }
  return isValidExerciseId(exerciseId);
}

function validateSyncPayload(
  raw: unknown
): { ok: true; data: SyncPayloadInput } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "invalid_sync_payload" };
  }

  const rawWorkspaces = raw.workspaces === undefined ? [] : raw.workspaces;
  const rawSnapshots = raw.snapshots === undefined ? [] : raw.snapshots;
  const rawNotes = raw.notes === undefined ? [] : raw.notes;
  const rawFsrsCards = raw.fsrsCards === undefined ? [] : raw.fsrsCards;

  if (
    !Array.isArray(rawWorkspaces) ||
    !Array.isArray(rawSnapshots) ||
    !Array.isArray(rawNotes) ||
    !Array.isArray(rawFsrsCards)
  ) {
    return { ok: false, error: "invalid_sync_arrays" };
  }

  const workspaces: SyncWorkspaceInput[] = [];
  for (const item of rawWorkspaces) {
    if (!isPlainRecord(item)) {
      return { ok: false, error: "invalid_workspace_record" };
    }
    if (typeof item.exerciseId !== "string" || !isValidExerciseId(item.exerciseId)) {
      return { ok: false, error: "invalid_workspace_exercise_id" };
    }
    const files = validateFilesMap(item.files);
    if (!files) {
      return { ok: false, error: "invalid_workspace_files" };
    }
    if (
      typeof item.activeFilePath !== "string" ||
      (item.activeFilePath.length > 0 && !isSafeRelativeFilePath(item.activeFilePath))
    ) {
      return { ok: false, error: "invalid_workspace_active_file" };
    }
    if (
      typeof item.updatedAt !== "number" ||
      !Number.isFinite(item.updatedAt) ||
      item.updatedAt < 0
    ) {
      return { ok: false, error: "invalid_workspace_updated_at" };
    }
    workspaces.push({
      exerciseId: item.exerciseId,
      files,
      activeFilePath: item.activeFilePath,
      updatedAt: Math.floor(item.updatedAt),
    });
  }

  const snapshots: SyncSnapshotInput[] = [];
  for (const item of rawSnapshots) {
    if (!isPlainRecord(item)) {
      return { ok: false, error: "invalid_snapshot_record" };
    }
    if (typeof item.exerciseId !== "string" || !isValidExerciseId(item.exerciseId)) {
      return { ok: false, error: "invalid_snapshot_exercise_id" };
    }
    if (typeof item.name !== "string") {
      return { ok: false, error: "invalid_snapshot_name" };
    }
    const trimmedName = item.name.trim();
    if (trimmedName.length === 0 || trimmedName.length > 200) {
      return { ok: false, error: "invalid_snapshot_name" };
    }
    const files = validateFilesMap(item.files);
    if (!files) {
      return { ok: false, error: "invalid_snapshot_files" };
    }
    if (
      typeof item.createdAt !== "number" ||
      !Number.isFinite(item.createdAt) ||
      item.createdAt < 0
    ) {
      return { ok: false, error: "invalid_snapshot_created_at" };
    }
    let serverId: string | undefined;
    if (item.serverId !== undefined && item.serverId !== null) {
      if (typeof item.serverId !== "string" || !SERVER_ID_RE.test(item.serverId)) {
        return { ok: false, error: "invalid_snapshot_server_id" };
      }
      serverId = item.serverId;
    }
    snapshots.push({
      serverId,
      exerciseId: item.exerciseId,
      name: trimmedName,
      files,
      createdAt: Math.floor(item.createdAt),
    });
  }

  const notes: SyncNoteInput[] = [];
  for (const item of rawNotes) {
    if (!isPlainRecord(item)) {
      return { ok: false, error: "invalid_note_record" };
    }
    if (
      typeof item.projectId !== "string" ||
      typeof item.exerciseId !== "string" ||
      !isValidNoteKey(item.exerciseId, item.projectId)
    ) {
      return { ok: false, error: "invalid_note_keys" };
    }
    if (typeof item.markdown !== "string") {
      return { ok: false, error: "invalid_note_markdown" };
    }
    if (
      typeof item.updatedAt !== "number" ||
      !Number.isFinite(item.updatedAt) ||
      item.updatedAt < 0
    ) {
      return { ok: false, error: "invalid_note_updated_at" };
    }
    notes.push({
      exerciseId: item.exerciseId,
      projectId: item.projectId,
      markdown: sanitizeMarkdownInput(item.markdown),
      updatedAt: Math.floor(item.updatedAt),
    });
  }

  const fsrsCards: SyncFsrsCardInput[] = [];
  for (const item of rawFsrsCards) {
    if (!isPlainRecord(item)) {
      return { ok: false, error: "invalid_fsrs_record" };
    }
    if (typeof item.quizItemId !== "string" || !QUIZ_ITEM_ID_RE.test(item.quizItemId)) {
      return { ok: false, error: "invalid_fsrs_quiz_item_id" };
    }
    if (typeof item.conceptId !== "string" || !isValidSlug(item.conceptId)) {
      return { ok: false, error: "invalid_fsrs_concept_id" };
    }
    if (typeof item.state !== "string" || !VALID_FSRS_STATES.has(item.state as FsrsState)) {
      return { ok: false, error: "invalid_fsrs_state" };
    }
    if (
      typeof item.stability !== "number" ||
      !Number.isFinite(item.stability) ||
      item.stability < 0
    ) {
      return { ok: false, error: "invalid_fsrs_stability" };
    }
    if (
      typeof item.difficulty !== "number" ||
      !Number.isFinite(item.difficulty) ||
      item.difficulty < 0
    ) {
      return { ok: false, error: "invalid_fsrs_difficulty" };
    }
    if (
      typeof item.elapsedDays !== "number" ||
      !Number.isInteger(item.elapsedDays) ||
      item.elapsedDays < 0 ||
      typeof item.scheduledDays !== "number" ||
      !Number.isInteger(item.scheduledDays) ||
      item.scheduledDays < 0 ||
      typeof item.reps !== "number" ||
      !Number.isInteger(item.reps) ||
      item.reps < 0 ||
      typeof item.lapses !== "number" ||
      !Number.isInteger(item.lapses) ||
      item.lapses < 0
    ) {
      return { ok: false, error: "invalid_fsrs_counters" };
    }

    let lastRating: FsrsRating | null | undefined;
    if (item.lastRating !== undefined && item.lastRating !== null) {
      if (
        item.lastRating !== 1 &&
        item.lastRating !== 2 &&
        item.lastRating !== 3 &&
        item.lastRating !== 4
      ) {
        return { ok: false, error: "invalid_fsrs_last_rating" };
      }
      lastRating = item.lastRating;
    }

    let lastReviewAt: number | undefined;
    if (item.lastReviewAt !== undefined && item.lastReviewAt !== null) {
      if (
        typeof item.lastReviewAt !== "number" ||
        !Number.isFinite(item.lastReviewAt) ||
        item.lastReviewAt < 0
      ) {
        return { ok: false, error: "invalid_fsrs_last_review_at" };
      }
      lastReviewAt = Math.floor(item.lastReviewAt);
    }

    if (
      typeof item.dueAt !== "number" ||
      !Number.isFinite(item.dueAt) ||
      item.dueAt < 0 ||
      typeof item.updatedAt !== "number" ||
      !Number.isFinite(item.updatedAt) ||
      item.updatedAt < 0
    ) {
      return { ok: false, error: "invalid_fsrs_timestamps" };
    }

    fsrsCards.push({
      quizItemId: item.quizItemId,
      conceptId: item.conceptId,
      state: item.state as FsrsState,
      stability: item.stability,
      difficulty: item.difficulty,
      elapsedDays: item.elapsedDays,
      scheduledDays: item.scheduledDays,
      reps: item.reps,
      lapses: item.lapses,
      lastRating: lastRating ?? null,
      lastReviewAt,
      dueAt: Math.floor(item.dueAt),
      updatedAt: Math.floor(item.updatedAt),
    });
  }

  return {
    ok: true,
    data: { workspaces, snapshots, notes, fsrsCards },
  };
}

function parseFilesJson(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (isPlainRecord(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") {
          out[k] = v;
        }
      }
      return out;
    }
  } catch {
    // ignore corrupt JSON fallback
  }
  return {};
}

async function fetchUserCloudState(userSub: string) {
  const [wsRes, snapRes, notesRes, fsrsRes] = await Promise.all([
    d1Query<DbWorkspaceRow>(
      `SELECT exercise_id, files_json, active_file_path, updated_at
       FROM user_workspaces
       WHERE user_sub = ?
       ORDER BY updated_at DESC`,
      [userSub]
    ),
    d1Query<DbSnapshotRow>(
      `SELECT id, exercise_id, name, files_json, created_at
       FROM user_snapshots
       WHERE user_sub = ?
       ORDER BY created_at DESC`,
      [userSub]
    ),
    d1Query<DbNoteRow>(
      `SELECT exercise_id, project_id, markdown, updated_at
       FROM user_notes
       WHERE user_sub = ?
       ORDER BY updated_at DESC`,
      [userSub]
    ),
    d1Query<DbFsrsRow>(
      `SELECT quiz_item_id, concept_id, state, stability, difficulty,
              elapsed_days, scheduled_days, reps, lapses, last_rating,
              last_review_at, due_at, updated_at
       FROM user_fsrs_cards
       WHERE user_sub = ?
       ORDER BY due_at ASC`,
      [userSub]
    ),
  ]);

  const workspaces = wsRes.results.map((row) => ({
    exerciseId: row.exercise_id,
    files: parseFilesJson(row.files_json),
    activeFilePath: row.active_file_path,
    updatedAt: Number(row.updated_at),
  }));

  const snapshots = snapRes.results.map((row) => ({
    serverId: row.id,
    exerciseId: row.exercise_id,
    name: row.name,
    files: parseFilesJson(row.files_json),
    createdAt: Number(row.created_at),
  }));

  const notes = notesRes.results.map((row) => ({
    exerciseId: row.exercise_id,
    projectId: row.project_id,
    markdown: row.markdown,
    updatedAt: Number(row.updated_at),
  }));

  const fsrsCards: SyncFsrsCardInput[] = fsrsRes.results.map((row) => {
    const state = VALID_FSRS_STATES.has(row.state as FsrsState)
      ? (row.state as FsrsState)
      : "new";
    const card: SyncFsrsCardInput = {
      quizItemId: row.quiz_item_id,
      conceptId: row.concept_id,
      state,
      stability: Number(row.stability),
      difficulty: Number(row.difficulty),
      elapsedDays: Number(row.elapsed_days),
      scheduledDays: Number(row.scheduled_days),
      reps: Number(row.reps),
      lapses: Number(row.lapses),
      dueAt: Number(row.due_at),
      updatedAt: Number(row.updated_at),
    };
    if (row.last_review_at !== null && row.last_review_at !== undefined) {
      card.lastReviewAt = Number(row.last_review_at);
    }
    if (
      row.last_rating === 1 ||
      row.last_rating === 2 ||
      row.last_rating === 3 ||
      row.last_rating === 4
    ) {
      card.lastRating = row.last_rating;
    }
    return card;
  });

  return { workspaces, snapshots, notes, fsrsCards };
}

export async function POST(request: NextRequest) {
  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const readResult = await readJsonWithSizeLimit(request, MAX_SYNC_PAYLOAD_BYTES);
  if (!readResult.ok) {
    return NextResponse.json(
      { error: readResult.error },
      { status: readResult.status }
    );
  }

  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const rateLimit = await rateLimitSync(request, user.sub);
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  if (!isD1Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "d1_unconfigured" }, { status: 503 }),
      rateLimit
    );
  }

  const validation = validateSyncPayload(readResult.data);
  if (!validation.ok) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: validation.error }, { status: 400 }),
      rateLimit
    );
  }

  const payload = validation.data;
  const nowIso = new Date().toISOString();

  await d1Execute(
    `INSERT INTO auth_users (sub, email, name, picture, role, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sub) DO UPDATE SET
       email = COALESCE(excluded.email, auth_users.email),
       name = COALESCE(excluded.name, auth_users.name),
       picture = COALESCE(excluded.picture, auth_users.picture),
       role = excluded.role,
       last_login_at = excluded.last_login_at`,
    [
      user.sub,
      user.email,
      user.name,
      user.picture,
      user.role,
      nowIso,
      nowIso,
    ]
  );

  const [existingWsRes, existingSnapRes, existingNotesRes, existingFsrsRes] =
    await Promise.all([
      d1Query<{ exercise_id: string; updated_at: number }>(
        `SELECT exercise_id, updated_at FROM user_workspaces WHERE user_sub = ?`,
        [user.sub]
      ),
      d1Query<{
        id: string;
        exercise_id: string;
        name: string;
        created_at: number;
      }>(
        `SELECT id, exercise_id, name, created_at FROM user_snapshots WHERE user_sub = ?`,
        [user.sub]
      ),
      d1Query<{ exercise_id: string; updated_at: number }>(
        `SELECT exercise_id, updated_at FROM user_notes WHERE user_sub = ?`,
        [user.sub]
      ),
      d1Query<{ quiz_item_id: string; updated_at: number }>(
        `SELECT quiz_item_id, updated_at FROM user_fsrs_cards WHERE user_sub = ?`,
        [user.sub]
      ),
    ]);

  const wsUpdatedAtByEx = new Map<string, number>();
  for (const row of existingWsRes.results) {
    wsUpdatedAtByEx.set(row.exercise_id, Number(row.updated_at));
  }

  const snapIdSet = new Set<string>();
  const snapCompositeSet = new Set<string>();
  for (const row of existingSnapRes.results) {
    snapIdSet.add(row.id);
    snapCompositeSet.add(
      `${row.exercise_id}\0${row.name}\0${Number(row.created_at)}`
    );
  }

  const noteUpdatedAtByKey = new Map<string, number>();
  for (const row of existingNotesRes.results) {
    noteUpdatedAtByKey.set(row.exercise_id, Number(row.updated_at));
  }

  const fsrsUpdatedAtById = new Map<string, number>();
  for (const row of existingFsrsRes.results) {
    fsrsUpdatedAtById.set(row.quiz_item_id, Number(row.updated_at));
  }

  const statements: D1Statement[] = [];
  let pushedCount = 0;
  let conflicts = 0;

  for (const ws of payload.workspaces) {
    const serverUpdatedAt = wsUpdatedAtByEx.get(ws.exerciseId);
    if (serverUpdatedAt !== undefined && serverUpdatedAt > ws.updatedAt) {
      conflicts += 1;
      continue;
    }
    wsUpdatedAtByEx.set(ws.exerciseId, ws.updatedAt);
    pushedCount += 1;
    statements.push({
      sql: `INSERT INTO user_workspaces (user_sub, exercise_id, files_json, active_file_path, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_sub, exercise_id) DO UPDATE SET
              files_json = excluded.files_json,
              active_file_path = excluded.active_file_path,
              updated_at = excluded.updated_at
            WHERE excluded.updated_at >= user_workspaces.updated_at`,
      params: [
        user.sub,
        ws.exerciseId,
        JSON.stringify(ws.files),
        ws.activeFilePath,
        ws.updatedAt,
      ],
    });
  }

  for (const snap of payload.snapshots) {
    const compositeKey = `${snap.exerciseId}\0${snap.name}\0${snap.createdAt}`;
    if (
      (snap.serverId && snapIdSet.has(snap.serverId)) ||
      snapCompositeSet.has(compositeKey)
    ) {
      continue;
    }
    const newId = snap.serverId ?? crypto.randomUUID();
    snapIdSet.add(newId);
    snapCompositeSet.add(compositeKey);
    pushedCount += 1;
    statements.push({
      sql: `INSERT INTO user_snapshots (id, user_sub, exercise_id, name, files_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO NOTHING`,
      params: [
        newId,
        user.sub,
        snap.exerciseId,
        snap.name,
        JSON.stringify(snap.files),
        snap.createdAt,
      ],
    });
  }

  for (const note of payload.notes) {
    const serverUpdatedAt = noteUpdatedAtByKey.get(note.exerciseId);
    if (serverUpdatedAt !== undefined && serverUpdatedAt > note.updatedAt) {
      conflicts += 1;
      continue;
    }
    noteUpdatedAtByKey.set(note.exerciseId, note.updatedAt);
    pushedCount += 1;
    statements.push({
      sql: `INSERT INTO user_notes (user_sub, exercise_id, project_id, markdown, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_sub, exercise_id) DO UPDATE SET
              project_id = excluded.project_id,
              markdown = excluded.markdown,
              updated_at = excluded.updated_at
            WHERE excluded.updated_at >= user_notes.updated_at`,
      params: [
        user.sub,
        note.exerciseId,
        note.projectId,
        note.markdown,
        note.updatedAt,
      ],
    });
  }

  for (const card of payload.fsrsCards) {
    const serverUpdatedAt = fsrsUpdatedAtById.get(card.quizItemId);
    if (serverUpdatedAt !== undefined && serverUpdatedAt > card.updatedAt) {
      conflicts += 1;
      continue;
    }
    fsrsUpdatedAtById.set(card.quizItemId, card.updatedAt);
    pushedCount += 1;
    statements.push({
      sql: `INSERT INTO user_fsrs_cards (
              user_sub, quiz_item_id, concept_id, state, stability, difficulty,
              elapsed_days, scheduled_days, reps, lapses, last_rating,
              last_review_at, due_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_sub, quiz_item_id) DO UPDATE SET
              concept_id = excluded.concept_id,
              state = excluded.state,
              stability = excluded.stability,
              difficulty = excluded.difficulty,
              elapsed_days = excluded.elapsed_days,
              scheduled_days = excluded.scheduled_days,
              reps = excluded.reps,
              lapses = excluded.lapses,
              last_rating = COALESCE(excluded.last_rating, user_fsrs_cards.last_rating),
              last_review_at = excluded.last_review_at,
              due_at = excluded.due_at,
              updated_at = excluded.updated_at
            WHERE excluded.updated_at >= user_fsrs_cards.updated_at`,
      params: [
        user.sub,
        card.quizItemId,
        card.conceptId,
        card.state,
        card.stability,
        card.difficulty,
        card.elapsedDays,
        card.scheduledDays,
        card.reps,
        card.lapses,
        card.lastRating ?? null,
        card.lastReviewAt ?? null,
        card.dueAt,
        card.updatedAt,
      ],
    });
  }

  if (statements.length > 0) {
    await d1Batch(statements);
  }

  const merged = await fetchUserCloudState(user.sub);
  const syncedAt = new Date().toISOString();

  return applyRateLimitHeaders(
    NextResponse.json(
      {
        ok: true,
        pushedCount,
        conflicts,
        workspaces: merged.workspaces,
        snapshots: merged.snapshots,
        notes: merged.notes,
        fsrsCards: merged.fsrsCards,
        syncedAt,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    ),
    rateLimit
  );
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const rateLimit = await rateLimitSync(request, user.sub);
  if (!rateLimit.allowed) {
    return rateLimitExceededResponse(rateLimit);
  }

  if (!isD1Configured()) {
    return applyRateLimitHeaders(
      NextResponse.json({ error: "d1_unconfigured" }, { status: 503 }),
      rateLimit
    );
  }

  const cloudState = await fetchUserCloudState(user.sub);

  return applyRateLimitHeaders(
    NextResponse.json(
      {
        schema_version: 2,
        exported_at: new Date().toISOString(),
        user: {
          sub: user.sub,
          email: user.email,
          name: user.name,
          picture: user.picture,
          role: user.role,
        },
        workspaces: cloudState.workspaces,
        snapshots: cloudState.snapshots,
        notes: cloudState.notes,
        fsrs_cards: cloudState.fsrsCards,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    ),
    rateLimit
  );
}
