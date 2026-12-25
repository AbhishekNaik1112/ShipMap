"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  Contrast,
  ExternalLink,
  HardDrive,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteBookPdf,
  getEditorPreferences,
  loadBookPdfBytes,
  saveBookPdf,
  saveEditorPreferences,
  studioDb,
  updatePdfLastPage,
  useLiveQuery,
  type EditorPreferencesRecord,
  type PdfBindingRecord,
} from "@/lib/studio-db";
import type { PdfOpenTarget } from "@/lib/studio-types";
import type { SourceEntry } from "@/lib/types";

const PdfViewerCanvas = dynamic(
  () => import("./PdfViewerCanvas").then((mod) => mod.PdfViewerCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center rounded-[6px] border border-hairline bg-canvas p-6 font-mono text-xs text-ink-muted">
        Loading client-side PDF engine...
      </div>
    ),
  }
);

export interface ByoPdfDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  books: SourceEntry[];
  initialTarget: PdfOpenTarget | null;
}

const DEFAULT_PREFS: EditorPreferencesRecord = {
  id: "default",
  vimMode: false,
  fontSize: 13,
  pdfInvertDark: true,
  updatedAt: 0,
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ByoPdfDrawer({
  open,
  onOpenChange,
  books,
  initialTarget,
}: ByoPdfDrawerProps) {
  const bindings = useLiveQuery(
    () => studioDb.pdfBindings.toArray(),
    [],
    [] as PdfBindingRecord[]
  );

  const prefs = useLiveQuery(
    () => getEditorPreferences(),
    [],
    DEFAULT_PREFS
  );

  const bindingsById = useMemo(() => {
    const map: Record<string, PdfBindingRecord> = {};
    for (const b of bindings) {
      map[b.sourceId] = b;
    }
    return map;
  }, [bindings]);

  const [selectedBookId, setSelectedBookId] = useState<string>(
    initialTarget?.sourceId ?? books[0]?.id ?? ""
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync selected book when drawer opens or initialTarget changes
  useEffect(() => {
    if (!open) return;
    if (
      initialTarget?.sourceId &&
      books.some((b) => b.id === initialTarget.sourceId)
    ) {
      setSelectedBookId(initialTarget.sourceId);
      return;
    }
    setSelectedBookId((prev) =>
      prev && books.some((b) => b.id === prev) ? prev : books[0]?.id ?? ""
    );
  }, [open, initialTarget, books]);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );

  const activeBinding = selectedBook
    ? bindingsById[selectedBook.id]
    : undefined;

  // Load locally stored PDF bytes when drawer opens or selected book changes
  useEffect(() => {
    if (!open || !selectedBook) {
      return;
    }
    let cancelled = false;
    setErrorMsg(null);
    setBusy(true);

    void (async () => {
      try {
        const bytes = await loadBookPdfBytes(selectedBook.id);
        if (cancelled) return;
        setPdfBytes(bytes);
        const savedBinding = await studioDb.pdfBindings.get(selectedBook.id);
        if (cancelled) return;
        const targetPage =
          initialTarget?.sourceId === selectedBook.id && initialTarget.page
            ? initialTarget.page
            : savedBinding?.lastPage ?? 1;
        setCurrentPage(Math.max(1, targetPage));
      } catch (err) {
        if (cancelled) return;
        setPdfBytes(null);
        setErrorMsg(
          err instanceof Error ? err.message : "Unable to read local PDF."
        );
      } finally {
        if (!cancelled) {
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, selectedBook, initialTarget]);

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedBook) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      await saveBookPdf(selectedBook.id, file);
      const bytes = await loadBookPdfBytes(selectedBook.id);
      setPdfBytes(bytes);
      setCurrentPage(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save local PDF."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePdf() {
    if (!selectedBook) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteBookPdf(selectedBook.id);
      setPdfBytes(null);
      setCurrentPage(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to remove local PDF."
      );
    } finally {
      setBusy(false);
    }
  }

  function handlePageChange(nextPage: number, numPages?: number) {
    setCurrentPage(nextPage);
    if (selectedBook) {
      void updatePdfLastPage(selectedBook.id, nextPage, numPages);
    }
  }

  async function handleToggleInvertDark() {
    await saveEditorPreferences({ pdfInvertDark: !prefs.pdfInvertDark });
  }

  const sectionHint =
    selectedBook && initialTarget?.sourceId === selectedBook.id
      ? initialTarget.sectionHint
      : undefined;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-2xl flex-col border-l border-border-strong bg-surface text-ink"
        >
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline bg-canvas px-4 py-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <BookOpen
                  className="h-4 w-4 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <Dialog.Title className="text-sm font-semibold text-ink">
                  BYO-PDF Reference Drawer
                </Dialog.Title>
                <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                  100% Local · Zero Upload
                </span>
              </div>
              <p className="text-xs text-ink-secondary">
                Attach your own legally owned book PDFs locally via browser OPFS
                (with IndexedDB fallback).
              </p>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close BYO-PDF drawer"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Book Selector & Local File Controls */}
          <div className="space-y-3 border-b border-hairline bg-surface px-4 py-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="byo-pdf-book-select"
                className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Referenced Book ({books.length})
              </label>
              <select
                id="byo-pdf-book-select"
                value={selectedBook?.id ?? ""}
                onChange={(e) => setSelectedBookId(e.target.value)}
                className="w-full rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              >
                {books.map((book) => {
                  const hasAttachment = Boolean(bindingsById[book.id]);
                  return (
                    <option key={book.id} value={book.id}>
                      {book.title}
                      {hasAttachment ? " [Attached]" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedBook ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-3 py-2 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-medium text-ink">
                    {selectedBook.authors.join(", ")} (
                    <span className="tabular-nums">{selectedBook.year}</span>)
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-muted">
                    {selectedBook.publisher ? (
                      <span>{selectedBook.publisher}</span>
                    ) : null}
                    {selectedBook.isbn ? (
                      <span className="tabular-nums">
                        ISBN {selectedBook.isbn}
                      </span>
                    ) : null}
                    <a
                      href={selectedBook.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-accent hover:underline"
                    >
                      <span>Publisher</span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  </div>
                  {sectionHint ? (
                    <div className="pt-0.5 font-mono text-[11px] text-accent">
                      Cited section: {sectionHint}
                    </div>
                  ) : null}
                </div>

                {activeBinding ? (
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-surface px-2 py-0.5 text-pass">
                      <HardDrive
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {activeBinding.storageKind === "opfs"
                          ? "OPFS"
                          : "IndexedDB"}
                      </span>
                    </span>
                    <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 tabular-nums text-ink-secondary">
                      {formatBytes(activeBinding.fileSize)}
                    </span>
                  </div>
                ) : (
                  <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                    No local file
                  </span>
                )}
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label="Attach local PDF file"
                  onChange={(e) => void handleFileSelect(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={!selectedBook || busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-45"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {activeBinding ? "Replace Local PDF" : "Attach Local PDF"}
                  </span>
                </button>

                {activeBinding ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemovePdf()}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-fail hover:border-fail/60 disabled:opacity-45"
                  >
                    <Trash2
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Remove PDF</span>
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                aria-pressed={prefs.pdfInvertDark}
                onClick={() => void handleToggleInvertDark()}
                className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  prefs.pdfInvertDark
                    ? "border-accent bg-accent-subtle text-accent"
                    : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
                }`}
              >
                <Contrast className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {prefs.pdfInvertDark ? "Invert PDF: On" : "Invert PDF: Off"}
                </span>
              </button>
            </div>

            {errorMsg ? (
              <div
                role="alert"
                className="rounded-[6px] border border-fail/50 bg-canvas px-3 py-2 text-xs text-fail"
              >
                {errorMsg}
              </div>
            ) : null}
          </div>

          {/* Viewer Body */}
          <div className="flex min-h-0 flex-1 flex-col p-4">
            {busy && !pdfBytes ? (
              <div className="flex flex-1 items-center justify-center rounded-[6px] border border-hairline bg-canvas p-6 font-mono text-xs text-ink-muted">
                Loading PDF from local browser storage...
              </div>
            ) : pdfBytes && selectedBook ? (
              <PdfViewerCanvas
                sourceId={selectedBook.id}
                pdfBytes={pdfBytes}
                pageNumber={currentPage}
                onPageChange={handlePageChange}
                invertDark={prefs.pdfInvertDark}
                sectionHint={sectionHint}
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-[8px] border border-dashed border-border-strong bg-canvas p-6 text-center">
                <BookOpen
                  className="h-7 w-7 text-ink-muted"
                  aria-hidden="true"
                />
                <div className="max-w-sm space-y-1">
                  <p className="text-sm font-medium text-ink">
                    No local PDF attached for this book
                  </p>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    ShipMap does not host copyrighted books. Select your own
                    local PDF copy above to read it side-by-side in OPFS /
                    IndexedDB storage.
                  </p>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
