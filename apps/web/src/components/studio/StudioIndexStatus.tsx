"use client";

import { CheckCircle2, Pencil } from "lucide-react";
import { studioDb, useLiveQuery } from "@/lib/studio-db";

export interface StudioIndexStatusProps {
  exerciseId: string;
}

type IndexStatusKind = "passed" | "self_verified" | "edited";

export function StudioIndexStatus({ exerciseId }: StudioIndexStatusProps) {
  const status = useLiveQuery(
    async (): Promise<IndexStatusKind | null> => {
      const [runtimeState, workspace] = await Promise.all([
        studioDb.exerciseRuntimeState.get(exerciseId),
        studioDb.workspaces.get(exerciseId),
      ]);

      if (runtimeState?.lastStatus === "passed") {
        return "passed";
      }
      if (runtimeState?.lastStatus === "self_verified") {
        return "self_verified";
      }
      if (workspace) {
        return "edited";
      }
      return null;
    },
    [exerciseId],
    null
  );

  if (!status) {
    return null;
  }

  if (status === "passed") {
    return (
      <span
        data-testid="studio-index-status"
        className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-pass/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-pass"
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Passed</span>
      </span>
    );
  }

  if (status === "self_verified") {
    return (
      <span
        data-testid="studio-index-status"
        className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-pass/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-pass"
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Self-Verified</span>
      </span>
    );
  }

  return (
    <span
      data-testid="studio-index-status"
      className="inline-flex items-center gap-1 rounded-[4px] border border-accent/40 bg-accent-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent"
    >
      <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>Edited</span>
    </span>
  );
}
