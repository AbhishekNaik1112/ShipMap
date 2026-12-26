"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Code2,
  Eye,
  EyeOff,
  HardDrive,
  MessageSquare,
  Send,
  ThumbsUp,
} from "lucide-react";
import {
  AUTH_CHANGE_EVENT,
  ApiError,
  createDiscussionRemote,
  hasSessionHint,
  isApiConfigured,
  listDiscussionsRemote,
  toggleDiscussionUpvoteRemote,
  type ApiDiscussion,
} from "@/lib/api-client";
import {
  createLocalDiscussion,
  listLocalDiscussions,
  toggleLocalDiscussionUpvote,
  useLiveQuery,
  type LocalDiscussionRecord,
} from "@/lib/studio-db";

interface DiscussionTabProps {
  exerciseSlug: string;
}

interface NormalizedDiscussion {
  id: string;
  authorLabel: string;
  authorVerified: boolean;
  title: string;
  body: string;
  isSolutionShowcase: boolean;
  upvoteCount: number;
  viewerHasUpvoted: boolean;
  createdAt: number;
}

function fromApiDiscussion(item: ApiDiscussion): NormalizedDiscussion {
  return {
    id: item.id,
    authorLabel: item.author_username ? `@${item.author_username}` : "Member",
    authorVerified: Boolean(item.author_verified),
    title: item.title,
    body: item.body,
    isSolutionShowcase: item.is_solution_showcase,
    upvoteCount: item.upvote_count,
    viewerHasUpvoted: item.viewer_has_upvoted,
    createdAt: Date.parse(item.created_at) || Date.now(),
  };
}

function fromLocalDiscussion(
  item: LocalDiscussionRecord
): NormalizedDiscussion {
  return {
    id: item.id,
    authorLabel: item.authorLabel,
    authorVerified: false,
    title: item.title,
    body: item.body,
    isSolutionShowcase: item.isSolutionShowcase,
    upvoteCount: item.upvoteCount,
    viewerHasUpvoted: item.viewerHasUpvoted,
    createdAt: item.createdAt,
  };
}

export function DiscussionTab({ exerciseSlug }: DiscussionTabProps) {
  const apiConfigured = isApiConfigured();
  const [useRemote, setUseRemote] = useState<boolean>(
    () => apiConfigured && hasSessionHint()
  );
  const [remotePosts, setRemotePosts] = useState<NormalizedDiscussion[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isShowcase, setIsShowcase] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showShowcases, setShowShowcases] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const localRows = useLiveQuery(
    () => listLocalDiscussions(exerciseSlug),
    [exerciseSlug],
    [] as LocalDiscussionRecord[]
  );

  const fetchRemote = useCallback(async () => {
    if (!apiConfigured || !hasSessionHint()) {
      setUseRemote(false);
      return;
    }
    setUseRemote(true);
    setRemoteLoading(true);
    try {
      const items = await listDiscussionsRemote(exerciseSlug);
      setRemotePosts(items.map(fromApiDiscussion));
    } catch {
      // Keep UI usable if offline
    } finally {
      setRemoteLoading(false);
    }
  }, [apiConfigured, exerciseSlug]);

  useEffect(() => {
    const syncMode = () => {
      const active = apiConfigured && hasSessionHint();
      setUseRemote(active);
      if (active) {
        void fetchRemote();
      } else {
        setRemotePosts([]);
      }
    };
    syncMode();
    window.addEventListener(AUTH_CHANGE_EVENT, syncMode);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, syncMode);
  }, [apiConfigured, fetchRemote]);

  const posts = useMemo<NormalizedDiscussion[]>(() => {
    if (useRemote) {
      return [...remotePosts].sort((a, b) => {
        if (b.upvoteCount !== a.upvoteCount) {
          return b.upvoteCount - a.upvoteCount;
        }
        return b.createdAt - a.createdAt;
      });
    }
    return localRows.map(fromLocalDiscussion);
  }, [useRemote, remotePosts, localRows]);

  const qaPosts = useMemo(
    () => posts.filter((p) => !p.isSolutionShowcase),
    [posts]
  );
  const showcasePosts = useMemo(
    () => posts.filter((p) => p.isSolutionShowcase),
    [posts]
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (trimmedTitle.length < 3 || trimmedBody.length < 5 || submitting) {
      setErrorMessage(
        "Title must be at least 3 characters and body at least 5 characters."
      );
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      if (useRemote) {
        const created = await createDiscussionRemote(exerciseSlug, {
          title: trimmedTitle,
          body: trimmedBody,
          is_solution_showcase: isShowcase,
        });
        setRemotePosts((prev) => [fromApiDiscussion(created), ...prev]);
      } else {
        await createLocalDiscussion({
          exerciseSlug,
          title: trimmedTitle,
          body: trimmedBody,
          isSolutionShowcase: isShowcase,
        });
      }
      setTitle("");
      setBody("");
      if (isShowcase) {
        setShowShowcases(true);
      }
      setIsShowcase(false);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Failed to publish post."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleUpvote(id: string) {
    setErrorMessage(null);
    try {
      if (useRemote) {
        const res = await toggleDiscussionUpvoteRemote(id);
        const updated = fromApiDiscussion(res.discussion);
        setRemotePosts((prev) =>
          prev.map((item) => (item.id === id ? updated : item))
        );
      } else {
        await toggleLocalDiscussionUpvote(id);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Unable to update upvote."
      );
    }
  }

  function renderPostCard(post: NormalizedDiscussion) {
    return (
      <article
        key={post.id}
        data-testid="discussion-post-card"
        className="rounded-[6px] border border-hairline bg-canvas p-3 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-medium text-ink">
                {post.authorLabel}
              </span>
              {post.authorVerified ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-surface px-1.5 py-0 font-mono text-[10px] text-pass">
                  <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>Verified</span>
                </span>
              ) : null}
              {post.isSolutionShowcase ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-accent/40 bg-accent-subtle px-1.5 py-0 font-mono text-[10px] text-accent">
                  <Code2 className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>Solution Showcase</span>
                </span>
              ) : null}
              <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                {new Date(post.createdAt).toLocaleDateString()}
              </span>
            </div>
            <h4 className="break-words text-sm font-semibold text-ink">
              {post.title}
            </h4>
          </div>

          <button
            type="button"
            data-testid="discussion-upvote-btn"
            aria-pressed={post.viewerHasUpvoted}
            aria-label={`Upvote ${post.title}`}
            onClick={() => void handleToggleUpvote(post.id)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
              post.viewerHasUpvoted
                ? "border-accent bg-accent-subtle text-accent"
                : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            <ThumbsUp className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{post.upvoteCount}</span>
          </button>
        </div>

        <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-ink-secondary">
          {post.body}
        </p>
      </article>
    );
  }

  return (
    <div className="space-y-4">
      {/* Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
          <MessageSquare
            className="h-3.5 w-3.5 shrink-0 text-accent"
            aria-hidden="true"
          />
          <span>Exercise Q&amp;A &amp; Showcases</span>
        </div>
        <span
          data-testid="discussion-storage-badge"
          className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-secondary"
        >
          {useRemote ? (
            <Cloud className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
          ) : (
            <HardDrive className="h-3 w-3 shrink-0" aria-hidden="true" />
          )}
          <span>{useRemote ? "Account Synced" : "Offline Local"}</span>
        </span>
      </div>

      {/* Composer */}
      <form
        data-testid="discussion-composer"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-2.5 rounded-[8px] border border-hairline bg-canvas p-3"
      >
        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          New Post
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-1.5 rounded-[6px] border border-fail/40 bg-surface p-2 text-xs text-fail"
          >
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <input
          type="text"
          data-testid="discussion-title-input"
          aria-label="Discussion title"
          required
          minLength={3}
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Question or approach summary..."
          className="w-full rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
        />

        <textarea
          data-testid="discussion-body-input"
          aria-label="Discussion body"
          required
          minLength={5}
          maxLength={10000}
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Share edge cases, failure modes, or architectural trade-offs..."
          className="w-full resize-y rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-xs leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              data-testid="discussion-showcase-checkbox"
              checked={isShowcase}
              onChange={(e) => setIsShowcase(e.target.checked)}
              className="h-3.5 w-3.5 rounded-[4px] border border-border-strong accent-accent"
            />
            <span>Mark as Solution Showcase</span>
          </label>

          <button
            type="submit"
            data-testid="discussion-submit-btn"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            <Send className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{submitting ? "Posting..." : "Post"}</span>
          </button>
        </div>
      </form>

      {/* Q&A Section */}
      <section aria-label="Questions and notes" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Q&amp;A Threads (
            <span className="tabular-nums">{qaPosts.length}</span>)
          </h3>
          {remoteLoading ? (
            <span className="font-mono text-[10px] text-ink-muted">
              Refreshing...
            </span>
          ) : null}
        </div>

        {qaPosts.length === 0 ? (
          <div
            data-testid="discussion-qa-empty"
            className="rounded-[6px] border border-hairline bg-canvas p-3 text-xs text-ink-muted"
          >
            No Q&amp;A posts yet for this exercise.
          </div>
        ) : (
          <div data-testid="discussion-qa-list" className="space-y-2.5">
            {qaPosts.map(renderPostCard)}
          </div>
        )}
      </section>

      {/* Gated Solution Showcase Section */}
      <section
        aria-label="Solution showcases"
        className="space-y-2.5 border-t border-hairline pt-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="discussion-showcase-toggle"
            aria-expanded={showShowcases}
            aria-controls="discussion-showcase-list"
            onClick={() => setShowShowcases((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
          >
            {showShowcases ? (
              <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Show Your Implementation</span>
            <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0 font-mono text-[10px] tabular-nums text-ink-muted">
              {showcasePosts.length}
            </span>
          </button>

          <span className="font-mono text-[10px] text-ink-muted">
            Spoiler-gated until expanded
          </span>
        </div>

        {showShowcases ? (
          <div id="discussion-showcase-list" data-testid="discussion-showcase-list">
            {showcasePosts.length === 0 ? (
              <div className="rounded-[6px] border border-hairline bg-canvas p-3 text-xs text-ink-muted">
                No solution showcases posted yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {showcasePosts.map(renderPostCard)}
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
