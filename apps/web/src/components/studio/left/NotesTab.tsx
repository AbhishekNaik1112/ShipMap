"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Marked, type Tokens } from "marked";
import { BookMarked, Eye, FileText, NotebookPen } from "lucide-react";
import {
  getNote,
  projectNoteKey,
  saveNote,
  studioDb,
  useLiveQuery,
  type NoteRecord,
} from "@/lib/studio-db";
import type {
  CodeSelectionSnippet,
  ExerciseStudioBundle,
} from "@/lib/studio-types";

interface NotesTabProps {
  bundle: ExerciseStudioBundle;
  pendingSnippet: CodeSelectionSnippet | null;
  onConsumePendingSnippet: () => void;
}

type NoteScope = "exercise" | "project";
type NoteMode = "edit" | "preview";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeLinkHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith("/") && !trimmed.startsWith("//")) ||
    trimmed.startsWith("#")
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatSnippetMarkdown(snippet: CodeSelectionSnippet): string {
  const fence = snippet.code.includes("```") ? "````" : "```";
  const lang = snippet.language === "text" ? "" : snippet.language;
  return `**File:** \`${snippet.filePath}#L${snippet.startLine}-L${snippet.endLine}\`\n${fence}${lang}\n${snippet.code}\n${fence}`;
}

export function NotesTab({
  bundle,
  pendingSnippet,
  onConsumePendingSnippet,
}: NotesTabProps) {
  const exerciseNoteKey = `${bundle.project.id}/${bundle.exercise.slug}`;
  const projNoteKey = projectNoteKey(bundle.project.id);

  const [scope, setScope] = useState<NoteScope>("exercise");
  const [mode, setMode] = useState<NoteMode>("edit");
  const [draft, setDraft] = useState("");
  const [saveState, setSaveState] = useState<"saved" | "saving">("saved");

  const activeNoteKey = scope === "exercise" ? exerciseNoteKey : projNoteKey;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const activeKeyRef = useRef(activeNoteKey);
  activeKeyRef.current = activeNoteKey;
  const loadedKeyRef = useRef<string | null>(null);
  const noteEpochRef = useRef(0);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightSnippetRef = useRef<CodeSelectionSnippet | null>(null);
  const lastConsumedSnippetRef = useRef<CodeSelectionSnippet | null>(null);

  const projectNotes = useLiveQuery(
    async () => {
      return studioDb.notes
        .where("projectId")
        .equals(bundle.project.id)
        .toArray();
    },
    [bundle.project.id],
    [] as NoteRecord[]
  );

  const nonEmptyNoteKeys = useMemo(() => {
    const set = new Set<string>();
    for (const note of projectNotes) {
      if (note.markdown.trim().length > 0) {
        set.add(note.exerciseId);
      }
    }
    return set;
  }, [projectNotes]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!dirtyRef.current) return;
    const keyToSave = activeKeyRef.current;
    const contentToSave = draftRef.current;
    dirtyRef.current = false;
    setSaveState("saving");
    await saveNote(keyToSave, bundle.project.id, contentToSave);
    setSaveState("saved");
  }, [bundle.project.id]);

  // Load note content whenever activeNoteKey changes
  useEffect(() => {
    let cancelled = false;
    const loadEpoch = ++noteEpochRef.current;
    dirtyRef.current = false;
    setSaveState("saved");

    void getNote(activeNoteKey).then((existing) => {
      if (
        cancelled ||
        noteEpochRef.current !== loadEpoch ||
        dirtyRef.current
      ) {
        return;
      }
      const md = existing?.markdown ?? "";
      setDraft(md);
      draftRef.current = md;
      loadedKeyRef.current = activeNoteKey;
    });

    return () => {
      cancelled = true;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        void saveNote(activeNoteKey, bundle.project.id, draftRef.current);
      }
    };
  }, [activeNoteKey, bundle.project.id]);

  // Consume pendingSnippet sent from CenterEditorPane
  useEffect(() => {
    if (!pendingSnippet) return;
    if (lastConsumedSnippetRef.current === pendingSnippet) return;
    if (inFlightSnippetRef.current === pendingSnippet) return;

    let cancelled = false;
    let completed = false;
    inFlightSnippetRef.current = pendingSnippet;
    ++noteEpochRef.current;
    const snippetBlock = formatSnippetMarkdown(pendingSnippet);

    void (async () => {
      try {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }

        if (activeKeyRef.current !== exerciseNoteKey && dirtyRef.current) {
          dirtyRef.current = false;
          await saveNote(
            activeKeyRef.current,
            bundle.project.id,
            draftRef.current
          );
          if (cancelled) return;
        }

        const baseMarkdown =
          activeKeyRef.current === exerciseNoteKey &&
          loadedKeyRef.current === exerciseNoteKey
            ? draftRef.current
            : (await getNote(exerciseNoteKey))?.markdown ?? "";

        if (cancelled) return;

        const trimmedBase = baseMarkdown.replace(/\s+$/, "");
        const nextMarkdown = trimmedBase
          ? `${trimmedBase}\n\n${snippetBlock}\n`
          : `${snippetBlock}\n`;

        await saveNote(exerciseNoteKey, bundle.project.id, nextMarkdown);
        if (cancelled) return;

        completed = true;
        lastConsumedSnippetRef.current = pendingSnippet;
        inFlightSnippetRef.current = null;
        ++noteEpochRef.current;
        dirtyRef.current = false;
        setScope("exercise");
        setDraft(nextMarkdown);
        draftRef.current = nextMarkdown;
        loadedKeyRef.current = exerciseNoteKey;
        setSaveState("saved");
        onConsumePendingSnippet();
      } finally {
        if (
          !cancelled &&
          !completed &&
          inFlightSnippetRef.current === pendingSnippet
        ) {
          inFlightSnippetRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
      if (!completed && inFlightSnippetRef.current === pendingSnippet) {
        inFlightSnippetRef.current = null;
      }
    };
  }, [
    pendingSnippet,
    exerciseNoteKey,
    bundle.project.id,
    onConsumePendingSnippet,
  ]);

  function handleScopeChange(nextScope: NoteScope) {
    if (nextScope === scope) return;
    void flushPendingSave().then(() => {
      setScope(nextScope);
    });
  }

  function handleDraftChange(nextValue: string) {
    ++noteEpochRef.current;
    setDraft(nextValue);
    draftRef.current = nextValue;
    dirtyRef.current = true;
    setSaveState("saving");

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    const targetKey = activeNoteKey;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      dirtyRef.current = false;
      void saveNote(targetKey, bundle.project.id, draftRef.current).then(() => {
        if (activeKeyRef.current === targetKey) {
          setSaveState("saved");
        }
      });
    }, 250);
  }

  const previewHtml = useMemo(() => {
    const siblingSlugSet = new Set(bundle.siblingExercises.map((s) => s.slug));
    const conceptIdSet = new Set(bundle.concepts.map((c) => c.id));

    const instance = new Marked({
      gfm: true,
      breaks: true,
    });

    instance.use({
      extensions: [
        {
          name: "wikilink",
          level: "inline",
          start(src: string) {
            const idx = src.indexOf("[[");
            return idx >= 0 ? idx : undefined;
          },
          tokenizer(src: string) {
            const match = /^\[\[([^[\]\r\n]+?)\]\]/.exec(src);
            if (!match || !match[1]) return undefined;
            return {
              type: "wikilink",
              raw: match[0],
              slug: match[1].trim(),
            };
          },
          renderer(token) {
            const rawSlug = String(token.slug ?? "").trim();
            const safeLabel = escapeHtml(rawSlug);

            if (rawSlug.includes("/")) {
              const parts = rawSlug.split("/");
              const projSlug = parts[0] ?? "";
              const exSlug = parts[1] ?? "";
              const projEntry = bundle.allProjectsIndex[projSlug];
              const isValidSibling =
                projSlug === bundle.project.id && siblingSlugSet.has(exSlug);
              const isValidFirst =
                Boolean(projEntry) && projEntry?.firstExerciseSlug === exSlug;

              if (parts.length === 2 && (isValidSibling || isValidFirst)) {
                return `<a href="/studio/${encodeURIComponent(
                  projSlug
                )}/${encodeURIComponent(
                  exSlug
                )}" class="sm-wikilink">[[${safeLabel}]]</a>`;
              }
              return `<code class="sm-wikilink-unknown">[[${safeLabel}]]</code>`;
            }

            const projectEntry = bundle.allProjectsIndex[rawSlug];
            if (projectEntry) {
              return `<a href="/tracks/${encodeURIComponent(
                projectEntry.trackId
              )}/${encodeURIComponent(
                rawSlug
              )}" class="sm-wikilink">[[${safeLabel}]]</a>`;
            }

            if (conceptIdSet.has(rawSlug)) {
              return `<a href="/docs/concepts/${encodeURIComponent(
                rawSlug
              )}" class="sm-wikilink">[[${safeLabel}]]</a>`;
            }

            return `<code class="sm-wikilink-unknown">[[${safeLabel}]]</code>`;
          },
        },
      ],
      renderer: {
        html({ text }: Tokens.HTML | Tokens.Tag) {
          return escapeHtml(text);
        },
        link({ href, title, tokens }: Tokens.Link) {
          const inner = this.parser.parseInline(tokens);
          const safeHref = isSafeLinkHref(href);
          if (!safeHref) {
            return `<span>${inner}</span>`;
          }
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
          const isExternal =
            safeHref.startsWith("https://") || safeHref.startsWith("http://");
          const relAttr = isExternal
            ? ' target="_blank" rel="noopener noreferrer"'
            : "";
          return `<a href="${escapeHtml(safeHref)}"${titleAttr}${relAttr}>${inner}</a>`;
        },
        image({ href, text }: Tokens.Image) {
          const safeHref = isSafeLinkHref(href);
          if (!safeHref) {
            return `<code>${escapeHtml(text || "image")}</code>`;
          }
          return `<a href="${escapeHtml(
            safeHref
          )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
            text || safeHref
          )}</a>`;
        },
      },
    });

    const parsed = instance.parse(draft, { async: false });
    return typeof parsed === "string" ? parsed : "";
  }, [draft, bundle.allProjectsIndex, bundle.concepts, bundle.project.id, bundle.siblingExercises]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Scope & Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
        <div
          role="group"
          aria-label="Note scope"
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            aria-pressed={scope === "exercise"}
            onClick={() => handleScopeChange("exercise")}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors ${
              scope === "exercise"
                ? "border-accent bg-accent-subtle text-accent"
                : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Exercise Note</span>
          </button>
          <button
            type="button"
            aria-pressed={scope === "project"}
            onClick={() => handleScopeChange("project")}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors ${
              scope === "project"
                ? "border-accent bg-accent-subtle text-accent"
                : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Project Note</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] text-ink-muted">
            {saveState === "saving" ? "Saving..." : "Saved locally"}
          </span>
          <div
            role="group"
            aria-label="Note view mode"
            className="flex items-center gap-1"
          >
            <button
              type="button"
              aria-pressed={mode === "edit"}
              onClick={() => setMode("edit")}
              className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-1 text-xs font-medium transition-colors ${
                mode === "edit"
                  ? "border-border-strong bg-subtle text-ink"
                  : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
              }`}
            >
              <NotebookPen className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === "preview"}
              onClick={() => setMode("preview")}
              className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-1 text-xs font-medium transition-colors ${
                mode === "preview"
                  ? "border-border-strong bg-subtle text-ink"
                  : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
              }`}
            >
              <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Preview</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sibling Exercise Notes Quick Links */}
      {bundle.siblingExercises.length > 1 ? (
        <div className="rounded-[6px] border border-hairline bg-canvas px-2.5 py-2">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
            Project Exercise Notes
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {bundle.siblingExercises.map((sib) => {
              const sibKey = `${bundle.project.id}/${sib.slug}`;
              const isCurrent = sib.slug === bundle.exercise.slug;
              const hasNote = nonEmptyNoteKeys.has(sibKey);
              return (
                <Link
                  key={sib.slug}
                  href={`/studio/${bundle.project.id}/${sib.slug}`}
                  className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                    isCurrent
                      ? "border-accent bg-accent-subtle text-accent"
                      : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <span className="tabular-nums">
                    {String(sib.order).padStart(2, "0")}
                  </span>
                  <span>{sib.title}</span>
                  {hasNote ? (
                    <span
                      title="Has saved note"
                      className="h-1.5 w-1.5 rounded-full bg-accent"
                      aria-label="has note"
                    />
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Edit or Preview Area */}
      {mode === "edit" ? (
        <div className="flex min-h-[260px] flex-1 flex-col gap-1.5">
          <textarea
            aria-label={
              scope === "exercise"
                ? "Exercise Markdown notes"
                : "Project Markdown notes"
            }
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => void flushPendingSave()}
            placeholder={
              scope === "exercise"
                ? "Capture observations, failure modes, and code snippets (Cmd/Ctrl+Shift+N from editor).\n\nLink items with [[project-slug]], [[project-slug/exercise-slug]], or [[concept-slug]]."
                : "Project-wide architecture notes across all exercises in this project..."
            }
            className="min-h-[260px] w-full flex-1 resize-y rounded-[6px] border border-hairline bg-canvas p-3 font-mono text-xs leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <p className="font-mono text-[10px] text-ink-muted">
            Wikilinks: <code>[[{bundle.project.id}]]</code> ·{" "}
            <code>[[{exerciseNoteKey}]]</code>
            {bundle.concepts[0] ? (
              <>
                {" "}
                · <code>[[{bundle.concepts[0].id}]]</code>
              </>
            ) : null}
          </p>
        </div>
      ) : (
        <div className="min-h-[260px] flex-1 overflow-y-auto rounded-[6px] border border-hairline bg-canvas p-3.5">
          {draft.trim().length === 0 ? (
            <p className="text-xs text-ink-muted">
              No notes recorded yet for this{" "}
              {scope === "exercise" ? "exercise" : "project"}. Switch to Edit to
              start writing Markdown notes.
            </p>
          ) : (
            <div
              className="docs-prose min-w-0 break-words text-sm"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          )}
        </div>
      )}
    </div>
  );
}
