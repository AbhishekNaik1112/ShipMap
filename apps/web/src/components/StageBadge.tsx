import { Compass, Flag, Layers, Sprout, Wrench } from "lucide-react";
import type { CurriculumStage } from "@/lib/types";

interface StageBadgeProps {
  stage: CurriculumStage;
  compact?: boolean;
}

const STAGE_META: Record<
  CurriculumStage,
  {
    label: string;
    shortLabel: string;
    stepPrefix: string;
    icon: typeof Sprout;
    className: string;
  }
> = {
  first_principles: {
    label: "First Principles",
    shortLabel: "0. First Principles",
    stepPrefix: "Stage 0",
    icon: Compass,
    className: "border-hairline bg-canvas text-ink",
  },
  beginner: {
    label: "Beginner",
    shortLabel: "1. Beginner",
    stepPrefix: "Stage 1",
    icon: Sprout,
    className: "border-pass/40 bg-subtle text-pass",
  },
  intermediate: {
    label: "Intermediate",
    shortLabel: "2. Intermediate",
    stepPrefix: "Stage 2",
    icon: Wrench,
    className: "border-accent/40 bg-accent-subtle text-accent",
  },
  advanced: {
    label: "Advanced",
    shortLabel: "3. Advanced",
    stepPrefix: "Stage 3",
    icon: Layers,
    className: "border-warn/40 bg-subtle text-warn",
  },
};

export function formatStageHeading(stage: CurriculumStage): string {
  const meta = STAGE_META[stage];
  return `${meta.stepPrefix}: ${meta.label}`;
}

export function StageBadge({ stage, compact = false }: StageBadgeProps) {
  const meta = STAGE_META[stage];
  const Icon = meta.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${meta.className}`}
    >
      <Icon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.label : meta.shortLabel}</span>
    </span>
  );
}

export function StartHereBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border border-accent/40 bg-accent-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
      <Flag className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
      <span>Start Here</span>
    </span>
  );
}
