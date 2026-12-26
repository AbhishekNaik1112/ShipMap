"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Square,
  CheckSquare,
  Terminal,
} from "lucide-react";
import {
  getRuntimeState,
  saveRuntimeState,
  useLiveQuery,
} from "@/lib/studio-db";
import type {
  ExerciseStudioBundle,
  RuntimeStatusSnapshot,
} from "@/lib/studio-types";

export interface LocalCliPanelProps {
  bundle: ExerciseStudioBundle;
  onStatusChange?: (snapshot: RuntimeStatusSnapshot) => void;
}

function formatReceiptTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(ts);
  }
}

export function LocalCliPanel({ bundle, onStatusChange }: LocalCliPanelProps) {
  const exerciseId = `${bundle.project.id}/${bundle.exercise.slug}`;
  const shipmapInitCmd = `shipmap init ${bundle.project.id} ${bundle.exercise.slug} --dir .`;
  const shipmapVerifyCmd = "shipmap verify .";
  const shipmapSubmitCmd = "shipmap submit . --api-url <url> --dry-run";
  const specCommand = bundle.exercise.verification_spec.command;
  const rubricItems = bundle.exercise.verification_spec.rubric;
  const limitationNote = bundle.runtime.pyodideLimitationNote;

  const runtimeState = useLiveQuery(
    () => getRuntimeState(exerciseId),
    [exerciseId],
    undefined
  );

  const [copiedKey, setCopiedKey] = useState<
    "init" | "verify" | "submit" | "spec" | null
  >(null);

  const checkedIndices = runtimeState?.checkedRubricIndices ?? [];
  const isSelfVerified = runtimeState?.lastStatus === "self_verified";
  const verifiedAt = isSelfVerified ? runtimeState?.updatedAt : undefined;

  async function handleCopy(
    key: "init" | "verify" | "submit" | "spec",
    text: string
  ) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  async function handleToggleRubric(index: number) {
    const current = runtimeState?.checkedRubricIndices ?? [];
    const exists = current.includes(index);
    const nextIndices = exists
      ? current.filter((i) => i !== index)
      : [...current, index].sort((a, b) => a - b);

    await saveRuntimeState({
      exerciseId,
      checkedRubricIndices: nextIndices,
      lastStatus: runtimeState?.lastStatus ?? "idle",
      lastDurationMs: runtimeState?.lastDurationMs,
    });
  }

  async function handleToggleSelfVerified() {
    const nextStatus = isSelfVerified ? "idle" : "self_verified";
    await saveRuntimeState({
      exerciseId,
      checkedRubricIndices: runtimeState?.checkedRubricIndices ?? [],
      lastStatus: nextStatus,
      lastDurationMs: runtimeState?.lastDurationMs,
    });
    onStatusChange?.({
      status: nextStatus,
      durationMs: runtimeState?.lastDurationMs,
    });
  }

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
      {limitationNote && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-[8px] border border-warn/40 bg-warn/10 p-3 text-xs text-ink"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-warn"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-ink">
              Local CLI Verification Recommended
            </p>
            <p className="leading-relaxed text-ink-secondary">
              {limitationNote}
            </p>
          </div>
        </div>
      )}

      <section className="space-y-2.5 rounded-[8px] border border-hairline bg-surface p-3">
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>Local Verification Commands</span>
        </div>

        <div className="space-y-2">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-ink-secondary">
              1. Initialize Local Workspace (<code>shipmap-cli</code>)
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">{shipmapInitCmd}</code>
              <button
                type="button"
                onClick={() => void handleCopy("init", shipmapInitCmd)}
                className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                {copiedKey === "init" ? (
                  <Check className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === "init" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-ink-secondary">
              2. Run Official Local Verification
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">{shipmapVerifyCmd}</code>
              <button
                type="button"
                onClick={() => void handleCopy("verify", shipmapVerifyCmd)}
                className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                {copiedKey === "verify" ? (
                  <Check className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === "verify" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-ink-secondary">
              3. Inspect or Submit Signed Receipt
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">{shipmapSubmitCmd}</code>
              <button
                type="button"
                onClick={() => void handleCopy("submit", shipmapSubmitCmd)}
                className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                {copiedKey === "submit" ? (
                  <Check className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === "submit" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-ink-secondary">
              Direct Verification Command ({bundle.exercise.verification_spec.mode})
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2 font-mono text-[11px]">
              <code className="break-all text-ink">{specCommand}</code>
              <button
                type="button"
                onClick={() => void handleCopy("spec", specCommand)}
                className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                {copiedKey === "spec" ? (
                  <Check className="h-3 w-3 shrink-0 text-pass" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === "spec" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-2.5 rounded-[8px] border border-hairline bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <ClipboardCheck
              className="h-3.5 w-3.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span>Verification Rubric</span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {checkedIndices.length} / {rubricItems.length} checked
          </span>
        </div>

        {rubricItems.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No rubric items listed for this exercise.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {rubricItems.map((item, idx) => {
              const checked = checkedIndices.includes(idx);
              return (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => void handleToggleRubric(idx)}
                    aria-pressed={checked}
                    className="flex w-full items-start gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-2 text-left text-xs transition-colors hover:border-border-strong"
                  >
                    {checked ? (
                      <CheckSquare
                        className="mt-0.5 h-4 w-4 shrink-0 text-pass"
                        aria-hidden="true"
                      />
                    ) : (
                      <Square
                        className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={
                        checked
                          ? "leading-relaxed text-ink"
                          : "leading-relaxed text-ink-secondary"
                      }
                    >
                      {item}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-hairline bg-surface p-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium text-ink">Local Verification Receipt</p>
          {isSelfVerified && verifiedAt ? (
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-pass">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Self-verified {formatReceiptTimestamp(verifiedAt)}</span>
            </p>
          ) : (
            <p className="text-[11px] text-ink-muted">
              Record a local receipt after tests pass on your machine.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleToggleSelfVerified()}
          aria-pressed={isSelfVerified}
          className={
            isSelfVerified
              ? "inline-flex items-center gap-1.5 rounded-[6px] border border-pass/50 bg-pass/10 px-3 py-1.5 text-xs font-medium text-pass transition-colors hover:border-pass"
              : "inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover"
          }
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isSelfVerified ? "Self-Verified (Clear)" : "Mark Self-Verified"}
          </span>
        </button>
      </section>
    </div>
  );
}
