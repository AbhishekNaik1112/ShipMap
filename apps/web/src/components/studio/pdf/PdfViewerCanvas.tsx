"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { RefProxy } from "pdfjs-dist/types/src/display/api";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  ListTree,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

export interface PdfViewerCanvasProps {
  sourceId: string;
  pdfBytes: Uint8Array;
  pageNumber: number;
  onPageChange: (page: number, numPages?: number) => void;
  invertDark: boolean;
  sectionHint?: string;
}

interface OutlineBookmark {
  id: string;
  title: string;
  pageNumber: number;
  level: number;
}

interface OutlineRawNode {
  title: string;
  dest: string | Array<unknown> | null;
  items?: OutlineRawNode[];
}

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreOutlineMatch(title: string, hint: string): number {
  const normTitle = normalizeSearchText(title);
  const normHint = normalizeSearchText(hint);
  if (!normTitle || !normHint) return 0;
  if (normTitle === normHint) return 100;
  if (normTitle.includes(normHint) || normHint.includes(normTitle)) return 80;

  const hintTokens = normHint.split(" ").filter((t) => t.length >= 2);
  if (hintTokens.length === 0) return 0;
  let matched = 0;
  for (const token of hintTokens) {
    if (normTitle.includes(token)) {
      matched += 1;
    }
  }
  return Math.round((matched / hintTokens.length) * 60);
}

export function PdfViewerCanvas({
  sourceId,
  pdfBytes,
  pageNumber,
  onPageChange,
  invertDark,
  sectionHint,
}: PdfViewerCanvasProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [pageInput, setPageInput] = useState<string>(String(pageNumber));
  const [outline, setOutline] = useState<OutlineBookmark[]>([]);
  const [outlineOpen, setOutlineOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>(sectionHint ?? "");
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);
  const [searching, setSearching] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const pdfProxyRef = useRef<PDFDocumentProxy | null>(null);
  const pageCacheRef = useRef<Map<number, string>>(new Map());

  // Memoize a fresh Uint8Array copy so pdf.js worker transfer never detaches caller bytes
  const documentFile = useMemo(() => {
    return { data: pdfBytes.slice() };
  }, [pdfBytes]);

  useEffect(() => {
    setPageInput(String(pageNumber));
  }, [pageNumber]);

  useEffect(() => {
    setSearchQuery(sectionHint ?? "");
    setSearchMatches([]);
    setActiveMatchIdx(0);
    setStatusNote(null);
  }, [sourceId, sectionHint]);

  useEffect(() => {
    pageCacheRef.current.clear();
    setOutline([]);
    setNumPages(0);
    setLoadError(null);
    pdfProxyRef.current = null;
  }, [documentFile]);

  const extractOutline = useCallback(async (pdf: PDFDocumentProxy) => {
    try {
      const rawOutline = (await pdf.getOutline()) as OutlineRawNode[] | null;
      if (!rawOutline || rawOutline.length === 0) {
        setOutline([]);
        return;
      }

      const collected: OutlineBookmark[] = [];
      let counter = 0;

      async function walk(nodes: OutlineRawNode[], level: number) {
        for (const node of nodes) {
          if (collected.length >= 250) break;
          let resolvedPage = 1;
          try {
            let destArray: Array<unknown> | null = null;
            if (typeof node.dest === "string") {
              destArray = await pdf.getDestination(node.dest);
            } else if (Array.isArray(node.dest)) {
              destArray = node.dest;
            }
            if (destArray && destArray.length > 0) {
              const refOrIndex = destArray[0];
              if (typeof refOrIndex === "number") {
                resolvedPage = Math.max(1, refOrIndex + 1);
              } else if (refOrIndex && typeof refOrIndex === "object") {
                const idx = await pdf.getPageIndex(refOrIndex as RefProxy);
                resolvedPage = Math.max(1, idx + 1);
              }
            }
          } catch {
            resolvedPage = 1;
          }

          counter += 1;
          collected.push({
            id: `${counter}-${node.title}`,
            title: node.title || "Untitled section",
            pageNumber: resolvedPage,
            level,
          });

          if (node.items && node.items.length > 0) {
            await walk(node.items, Math.min(level + 1, 3));
          }
        }
      }

      await walk(rawOutline, 0);
      setOutline(collected);
    } catch {
      setOutline([]);
    }
  }, []);

  function handleDocumentLoadSuccess(pdf: PDFDocumentProxy) {
    pdfProxyRef.current = pdf;
    setNumPages(pdf.numPages);
    setLoadError(null);
    const clamped = Math.min(pdf.numPages, Math.max(1, pageNumber));
    onPageChange(clamped, pdf.numPages);
    void extractOutline(pdf);
  }

  async function getPageTextLower(pageNum: number): Promise<string> {
    const cached = pageCacheRef.current.get(pageNum);
    if (cached !== undefined) return cached;
    const pdf = pdfProxyRef.current;
    if (!pdf) return "";
    try {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const joined = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .toLowerCase();
      pageCacheRef.current.set(pageNum, joined);
      return joined;
    } catch {
      return "";
    }
  }

  async function runTextSearch(rawQuery: string) {
    const pdf = pdfProxyRef.current;
    const trimmed = rawQuery.trim().toLowerCase();
    if (!pdf || !trimmed) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setStatusNote(null);
      return;
    }

    setSearching(true);
    setStatusNote(null);
    try {
      const matchedPages: number[] = [];
      for (let p = 1; p <= pdf.numPages; p += 1) {
        const text = await getPageTextLower(p);
        if (text.includes(trimmed)) {
          matchedPages.push(p);
        }
      }
      setSearchMatches(matchedPages);
      setActiveMatchIdx(0);
      if (matchedPages.length > 0 && matchedPages[0]) {
        onPageChange(matchedPages[0], pdf.numPages);
        setStatusNote(
          `Found ${matchedPages.length} matching page${matchedPages.length === 1 ? "" : "s"}`
        );
      } else {
        setStatusNote(`No exact text match for "${rawQuery.trim()}"`);
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleFindCitedSection() {
    if (!sectionHint) return;
    const pdf = pdfProxyRef.current;
    if (!pdf) return;

    // 1. Check extracted outline bookmarks first
    let bestBookmark: OutlineBookmark | null = null;
    let bestScore = 0;
    for (const item of outline) {
      const score = scoreOutlineMatch(item.title, sectionHint);
      if (score > bestScore) {
        bestScore = score;
        bestBookmark = item;
      }
    }

    if (bestBookmark && bestScore >= 40) {
      onPageChange(bestBookmark.pageNumber, pdf.numPages);
      setStatusNote(
        `Outline match: "${bestBookmark.title}" (p. ${bestBookmark.pageNumber})`
      );
      return;
    }

    // 2. Fallback to full-text scan (full hint first, then distinctive keyword)
    setSearching(true);
    try {
      const normHint = normalizeSearchText(sectionHint);
      const keywords = normHint
        .split(" ")
        .filter((w) => w.length >= 4 && !["chapter", "section", "part"].includes(w));
      const candidates = [normHint, ...keywords];

      for (const candidate of candidates) {
        if (!candidate) continue;
        const hits: number[] = [];
        for (let p = 1; p <= pdf.numPages; p += 1) {
          const text = normalizeSearchText(await getPageTextLower(p));
          if (text.includes(candidate)) {
            hits.push(p);
          }
        }
        if (hits.length > 0 && hits[0]) {
          setSearchMatches(hits);
          setActiveMatchIdx(0);
          onPageChange(hits[0], pdf.numPages);
          setStatusNote(
            `Matched "${candidate}" on p. ${hits[0]} (${hits.length} page${hits.length === 1 ? "" : "s"})`
          );
          return;
        }
      }
      setStatusNote(`Could not locate "${sectionHint}" in PDF text or outline.`);
    } finally {
      setSearching(false);
    }
  }

  function jumpToMatch(delta: number) {
    if (searchMatches.length === 0) return;
    const nextIdx =
      (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(nextIdx);
    const targetPage = searchMatches[nextIdx];
    if (targetPage) {
      onPageChange(targetPage, numPages || undefined);
    }
  }

  function commitPageInput() {
    const parsed = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(pageNumber));
      return;
    }
    const max = numPages > 0 ? numPages : parsed;
    const clamped = Math.min(max, Math.max(1, parsed));
    setPageInput(String(clamped));
    onPageChange(clamped, numPages || undefined);
  }

  const scale = zoomPercent / 100;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* Toolbar: Page, Zoom, Outline, Cited Section */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() =>
              onPageChange(Math.max(1, pageNumber - 1), numPages || undefined)
            }
            aria-label="Previous PDF page"
            className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-xs text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Prev</span>
          </button>

          <div className="flex items-center gap-1 font-mono text-xs tabular-nums">
            <input
              type="number"
              min={1}
              max={numPages || undefined}
              value={pageInput}
              aria-label="PDF page number"
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageInput}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitPageInput();
                }
              }}
              className="w-14 rounded-[4px] border border-hairline bg-surface px-1.5 py-1 text-center text-xs text-ink focus:border-accent focus:outline-none"
            />
            <span className="text-ink-muted">
              / {numPages > 0 ? numPages : "--"}
            </span>
          </div>

          <button
            type="button"
            disabled={numPages > 0 && pageNumber >= numPages}
            onClick={() =>
              onPageChange(
                numPages > 0
                  ? Math.min(numPages, pageNumber + 1)
                  : pageNumber + 1,
                numPages || undefined
              )
            }
            aria-label="Next PDF page"
            className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-xs text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-45"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={zoomPercent <= 75}
            onClick={() => setZoomPercent((z) => Math.max(75, z - 25))}
            aria-label="Zoom out"
            className="inline-flex items-center justify-center rounded-[4px] border border-hairline bg-surface p-1.5 text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-45"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-[3.25rem] text-center font-mono text-xs tabular-nums text-ink-secondary">
            {zoomPercent}%
          </span>
          <button
            type="button"
            disabled={zoomPercent >= 175}
            onClick={() => setZoomPercent((z) => Math.min(175, z + 25))}
            aria-label="Zoom in"
            className="inline-flex items-center justify-center rounded-[4px] border border-hairline bg-surface p-1.5 text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-45"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {outline.length > 0 ? (
            <button
              type="button"
              aria-expanded={outlineOpen}
              onClick={() => setOutlineOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-xs text-ink-secondary hover:border-border-strong hover:text-ink"
            >
              <ListTree className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">Outline ({outline.length})</span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 transition-transform ${
                  outlineOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>
      </div>

      {/* Search & Find Cited Section */}
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runTextSearch(searchQuery);
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5"
        >
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search text inside PDF..."
              aria-label="Search text inside PDF"
              className="w-full rounded-[6px] border border-hairline bg-canvas py-1 pl-7 pr-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="shrink-0 rounded-[6px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink disabled:opacity-45"
          >
            {searching ? "Scanning..." : "Search"}
          </button>
        </form>

        {searchMatches.length > 0 ? (
          <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
            <button
              type="button"
              onClick={() => jumpToMatch(-1)}
              aria-label="Previous search match"
              className="rounded-[4px] border border-hairline bg-surface px-1.5 py-1 text-ink-secondary hover:text-ink"
            >
              Prev
            </button>
            <span className="px-1 text-ink-secondary">
              {activeMatchIdx + 1}/{searchMatches.length}
            </span>
            <button
              type="button"
              onClick={() => jumpToMatch(1)}
              aria-label="Next search match"
              className="rounded-[4px] border border-hairline bg-surface px-1.5 py-1 text-ink-secondary hover:text-ink"
            >
              Next
            </button>
          </div>
        ) : null}

        {sectionHint ? (
          <button
            type="button"
            disabled={searching || numPages === 0}
            onClick={() => void handleFindCitedSection()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-accent/40 bg-accent-subtle px-2.5 py-1 text-xs font-medium text-accent hover:border-accent disabled:opacity-45"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Find cited section</span>
          </button>
        ) : null}
      </div>

      {statusNote ? (
        <div className="rounded-[4px] border border-hairline bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-secondary">
          {statusNote}
        </div>
      ) : null}

      {/* Collapsible Outline List */}
      {outlineOpen && outline.length > 0 ? (
        <nav
          aria-label="PDF outline bookmarks"
          className="max-h-40 overflow-y-auto rounded-[6px] border border-hairline bg-canvas p-2"
        >
          <ul className="space-y-1 text-xs">
            {outline.map((item) => (
              <li
                key={item.id}
                style={{ paddingLeft: `${item.level * 12}px` }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onPageChange(item.pageNumber, numPages || undefined);
                    setOutlineOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1 text-left text-ink-secondary hover:bg-subtle hover:text-ink"
                >
                  <span className="min-w-0 break-words">{item.title}</span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-muted">
                    p. {item.pageNumber}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {/* PDF Canvas Viewport */}
      <div className="min-h-0 flex-1 overflow-auto rounded-[6px] border border-hairline bg-canvas p-3">
        {loadError ? (
          <div className="rounded-[6px] border border-fail/40 bg-surface p-4 text-xs text-fail">
            {loadError}
          </div>
        ) : (
          <div
            data-testid="pdf-page-surface"
            className="mx-auto w-fit"
            style={{
              filter: invertDark ? "invert(0.92) hue-rotate(180deg)" : undefined,
            }}
          >
            <Document
              file={documentFile}
              onLoadSuccess={handleDocumentLoadSuccess}
              onLoadError={(err) =>
                setLoadError(
                  err instanceof Error ? err.message : "Failed to render PDF."
                )
              }
              loading={
                <div className="p-6 font-mono text-xs text-ink-muted">
                  Rendering PDF via local worker...
                </div>
              }
            >
              <Page
                pageNumber={pageNumber}
                scale={scale}
                renderTextLayer={true}
                renderAnnotationLayer={true}
                loading={
                  <div className="p-6 font-mono text-xs text-ink-muted">
                    Loading page {pageNumber}...
                  </div>
                }
              />
            </Document>
          </div>
        )}
      </div>
    </div>
  );
}
