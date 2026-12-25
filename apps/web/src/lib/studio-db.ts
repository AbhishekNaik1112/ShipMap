"use client";

import { useEffect, useRef, useState } from "react";
import Dexie, { liveQuery, type Table } from "dexie";

export interface WorkspaceRecord {
  exerciseId: string; // PK: "<project>/<exercise>"
  files: Record<string, string>; // edited starter files keyed by relative path ("starter/...")
  activeFilePath: string;
  updatedAt: number;
}

export interface SnapshotRecord {
  id?: number; // Auto-increment PK, indexed on exerciseId, createdAt
  exerciseId: string;
  name: string;
  files: Record<string, string>;
  createdAt: number;
}

export interface NoteRecord {
  exerciseId: string; // PK: "<project>/<exercise>" or "__project__:<projectId>"
  projectId: string; // Indexed
  markdown: string;
  updatedAt: number;
}

export interface QuizProgressRecord {
  id: string; // PK: "<conceptId>:<questionId>"
  conceptId: string; // Indexed
  questionId: string;
  revealed: boolean;
  selfGrade: "unanswered" | "knew_it" | "missed" | "review";
  updatedAt: number;
}

export interface EditorPreferencesRecord {
  id: "default"; // PK
  vimMode: boolean;
  fontSize: number; // clamped 12..20, default 13
  pdfInvertDark: boolean; // default true
  updatedAt: number;
}

export interface PdfBindingRecord {
  sourceId: string; // PK: book id from books.yaml
  fileName: string;
  fileSize: number;
  storageKind: "opfs" | "idb";
  opfsPath?: string;
  lastPage: number;
  numPages?: number;
  updatedAt: number;
}

export interface PdfFallbackBlobRecord {
  sourceId: string; // PK
  blob: Blob;
  updatedAt: number;
}

export interface ExerciseRuntimeStateRecord {
  exerciseId: string; // PK
  checkedRubricIndices: number[];
  lastStatus: "idle" | "passed" | "failed" | "error" | "self_verified";
  lastDurationMs?: number;
  updatedAt: number;
}

export class ShipMapStudioDb extends Dexie {
  workspaces!: Table<WorkspaceRecord, string>;
  snapshots!: Table<SnapshotRecord, number>;
  notes!: Table<NoteRecord, string>;
  quizProgress!: Table<QuizProgressRecord, string>;
  editorPreferences!: Table<EditorPreferencesRecord, "default">;
  pdfBindings!: Table<PdfBindingRecord, string>;
  pdfFallbackBlobs!: Table<PdfFallbackBlobRecord, string>;
  exerciseRuntimeState!: Table<ExerciseRuntimeStateRecord, string>;

  constructor() {
    super("shipmap-studio-db");
    this.version(1).stores({
      workspaces: "&exerciseId, updatedAt",
      snapshots: "++id, exerciseId, createdAt",
      notes: "&exerciseId, projectId, updatedAt",
      quizProgress: "&id, conceptId, updatedAt",
      editorPreferences: "&id",
      pdfBindings: "&sourceId, updatedAt",
      pdfFallbackBlobs: "&sourceId, updatedAt",
      exerciseRuntimeState: "&exerciseId, updatedAt",
    });
  }
}

let dbInstance: ShipMapStudioDb | null = null;

function isBrowserDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function getStudioDb(): ShipMapStudioDb {
  if (!dbInstance) {
    dbInstance = new ShipMapStudioDb();
  }
  return dbInstance;
}

export const studioDb: ShipMapStudioDb = new Proxy({} as ShipMapStudioDb, {
  get(_target, prop, receiver) {
    const instance = getStudioDb();
    const value = Reflect.get(instance, prop, receiver);
    if (typeof value === "function") {
      return value.bind(instance);
    }
    return value;
  },
});

export function useLiveQuery<T>(
  querier: () => Promise<T> | T,
  deps: readonly unknown[],
  initialValue: T
): T {
  const [value, setValue] = useState<T>(initialValue);
  const querierRef = useRef(querier);
  querierRef.current = querier;

  useEffect(() => {
    if (!isBrowserDbAvailable()) {
      return;
    }

    let active = true;
    const observable = liveQuery(() => querierRef.current());
    const subscription = observable.subscribe({
      next: (result) => {
        if (active) {
          setValue(result);
        }
      },
      error: (err) => {
        if (process.env.NODE_ENV !== "production") {
          console.error("[studio-db] useLiveQuery error:", err);
        }
      },
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}

export function projectNoteKey(projectId: string): string {
  return `__project__:${projectId}`;
}

export async function getWorkspace(
  exerciseId: string
): Promise<WorkspaceRecord | undefined> {
  if (!isBrowserDbAvailable()) return undefined;
  return getStudioDb().workspaces.get(exerciseId);
}

export async function saveWorkspace(
  record: Omit<WorkspaceRecord, "updatedAt">
): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().workspaces.put({
    ...record,
    updatedAt: Date.now(),
  });
}

export async function deleteWorkspace(exerciseId: string): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().workspaces.delete(exerciseId);
}

export async function listSnapshots(
  exerciseId: string
): Promise<SnapshotRecord[]> {
  if (!isBrowserDbAvailable()) return [];
  const items = await getStudioDb()
    .snapshots.where("exerciseId")
    .equals(exerciseId)
    .toArray();
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function createSnapshot(
  exerciseId: string,
  name: string,
  files: Record<string, string>
): Promise<number> {
  if (!isBrowserDbAvailable()) return -1;
  const trimmedName = name.trim() || "Checkpoint";
  return getStudioDb().snapshots.add({
    exerciseId,
    name: trimmedName,
    files: { ...files },
    createdAt: Date.now(),
  });
}

export async function deleteSnapshot(id: number): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().snapshots.delete(id);
}

export async function getNote(
  noteKey: string
): Promise<NoteRecord | undefined> {
  if (!isBrowserDbAvailable()) return undefined;
  return getStudioDb().notes.get(noteKey);
}

export async function saveNote(
  noteKey: string,
  projectId: string,
  markdown: string
): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().notes.put({
    exerciseId: noteKey,
    projectId,
    markdown,
    updatedAt: Date.now(),
  });
}

export async function saveQuizProgress(
  record: Omit<QuizProgressRecord, "updatedAt">
): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().quizProgress.put({
    ...record,
    updatedAt: Date.now(),
  });
}

const DEFAULT_EDITOR_PREFERENCES: EditorPreferencesRecord = {
  id: "default",
  vimMode: false,
  fontSize: 13,
  pdfInvertDark: true,
  updatedAt: 0,
};

function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return 13;
  return Math.min(20, Math.max(12, Math.round(size)));
}

export async function getEditorPreferences(): Promise<EditorPreferencesRecord> {
  if (!isBrowserDbAvailable()) {
    return { ...DEFAULT_EDITOR_PREFERENCES };
  }
  const existing = await getStudioDb().editorPreferences.get("default");
  if (!existing) {
    return { ...DEFAULT_EDITOR_PREFERENCES };
  }
  return {
    ...existing,
    fontSize: clampFontSize(existing.fontSize),
  };
}

export async function saveEditorPreferences(
  patch: Partial<Omit<EditorPreferencesRecord, "id" | "updatedAt">>
): Promise<EditorPreferencesRecord> {
  const current = await getEditorPreferences();
  const next: EditorPreferencesRecord = {
    id: "default",
    vimMode: patch.vimMode ?? current.vimMode,
    fontSize: clampFontSize(patch.fontSize ?? current.fontSize),
    pdfInvertDark: patch.pdfInvertDark ?? current.pdfInvertDark,
    updatedAt: Date.now(),
  };
  if (isBrowserDbAvailable()) {
    await getStudioDb().editorPreferences.put(next);
  }
  return next;
}

export async function getRuntimeState(
  exerciseId: string
): Promise<ExerciseRuntimeStateRecord | undefined> {
  if (!isBrowserDbAvailable()) return undefined;
  return getStudioDb().exerciseRuntimeState.get(exerciseId);
}

export async function saveRuntimeState(
  record: Omit<ExerciseRuntimeStateRecord, "updatedAt">
): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  await getStudioDb().exerciseRuntimeState.put({
    ...record,
    updatedAt: Date.now(),
  });
}

const OPFS_PDF_DIR = "shipmap-pdfs";

function sanitizePdfFilename(sourceId: string): string {
  const safe = sourceId.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${safe || "document"}.pdf`;
}

function isValidPdfFile(file: File): boolean {
  const hasPdfMime = file.type === "application/pdf";
  const hasPdfExt = file.name.toLowerCase().endsWith(".pdf");
  return (hasPdfMime || hasPdfExt) && file.size > 0;
}

export async function saveBookPdf(
  sourceId: string,
  file: File
): Promise<PdfBindingRecord> {
  if (!isValidPdfFile(file)) {
    throw new Error("Please select a non-empty PDF file (.pdf).");
  }
  if (!isBrowserDbAvailable()) {
    throw new Error("Browser storage is unavailable.");
  }

  const db = getStudioDb();
  const now = Date.now();
  const pdfFileName = sanitizePdfFilename(sourceId);
  let storageKind: "opfs" | "idb" = "idb";
  let opfsPath: string | undefined;

  if (
    typeof navigator !== "undefined" &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === "function"
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_PDF_DIR, { create: true });
      const fileHandle = await dir.getFileHandle(pdfFileName, { create: true });
      const writable = await fileHandle.createWritable();
      try {
        await writable.write(file);
        await writable.close();
      } catch (writeErr) {
        try {
          await writable.abort();
        } catch {
          // ignore abort failure
        }
        throw writeErr;
      }
      storageKind = "opfs";
      opfsPath = `${OPFS_PDF_DIR}/${pdfFileName}`;
      await db.pdfFallbackBlobs.delete(sourceId);
    } catch {
      storageKind = "idb";
      opfsPath = undefined;
    }
  }

  if (storageKind === "idb") {
    await db.pdfFallbackBlobs.put({
      sourceId,
      blob: file,
      updatedAt: now,
    });
  }

  const record: PdfBindingRecord = {
    sourceId,
    fileName: file.name,
    fileSize: file.size,
    storageKind,
    opfsPath,
    lastPage: 1,
    updatedAt: now,
  };

  await db.pdfBindings.put(record);
  return record;
}

export async function loadBookPdfBytes(
  sourceId: string
): Promise<Uint8Array | null> {
  if (!isBrowserDbAvailable()) return null;
  const db = getStudioDb();
  const binding = await db.pdfBindings.get(sourceId);
  if (!binding) return null;

  if (
    binding.storageKind === "opfs" &&
    typeof navigator !== "undefined" &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === "function"
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_PDF_DIR);
      const fileHandle = await dir.getFileHandle(
        sanitizePdfFilename(sourceId)
      );
      const file = await fileHandle.getFile();
      const buffer = await file.arrayBuffer();
      return new Uint8Array(buffer);
    } catch {
      // Fall through to IndexedDB fallback check if OPFS read failed
    }
  }

  const fallback = await db.pdfFallbackBlobs.get(sourceId);
  if (!fallback) return null;
  const buffer = await fallback.blob.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function updatePdfLastPage(
  sourceId: string,
  lastPage: number,
  numPages?: number
): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  const db = getStudioDb();
  const existing = await db.pdfBindings.get(sourceId);
  if (!existing) return;

  const clampedPage =
    numPages && numPages > 0
      ? Math.min(numPages, Math.max(1, Math.floor(lastPage)))
      : Math.max(1, Math.floor(lastPage));

  await db.pdfBindings.put({
    ...existing,
    lastPage: clampedPage,
    numPages: numPages ?? existing.numPages,
    updatedAt: Date.now(),
  });
}

export async function deleteBookPdf(sourceId: string): Promise<void> {
  if (!isBrowserDbAvailable()) return;
  const db = getStudioDb();

  if (
    typeof navigator !== "undefined" &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === "function"
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_PDF_DIR);
      await dir.removeEntry(sanitizePdfFilename(sourceId));
    } catch {
      // Ignore NotFoundError or unavailable OPFS
    }
  }

  await db.transaction(
    "rw",
    db.pdfBindings,
    db.pdfFallbackBlobs,
    async () => {
      await db.pdfFallbackBlobs.delete(sourceId);
      await db.pdfBindings.delete(sourceId);
    }
  );
}
