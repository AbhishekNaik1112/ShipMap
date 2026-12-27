"use client";

import Link from "next/link";
import { ArrowUpRight, CheckCircle2, CircleDashed, Cpu, HardDrive, Terminal } from "lucide-react";
import { StageBadge, StartHereBadge } from "./StageBadge";
import { getStartHereProjectIds, type StageFilter } from "@/lib/dag";
import type { CurriculumStage, Project, RuntimeTier, Track } from "@/lib/types";

export interface CurriculumRow {
  id: string;
  kind: "project" | "planned_project" | "metadata_track";
  code: string;
  title: string;
  trackId: string;
  projectId?: string;
  stage?: CurriculumStage;
  isStartHere?: boolean;
  prerequisites: string[];
  estimatedHoursLabel: string;
  exerciseCountLabel: string;
  runtimeTier?: RuntimeTier;
  statusLabel: string;
  isActive: boolean;
  href?: string;
}

interface CurriculumTableProps {
  rows: CurriculumRow[];
  selectedId: string;
  onSelectRow: (row: CurriculumRow) => void;
}

function RuntimeTierBadge({ tier }: { tier?: RuntimeTier }) {
  if (!tier) {
    return (
      <span className="font-mono text-[11px] text-ink-muted">—</span>
    );
  }
  switch (tier) {
    case "wasm":
      return (
        <span className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
          <Cpu className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
          <span>WASM</span>
        </span>
      );
    case "cloud_sandbox":
      return (
        <span className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
          <HardDrive className="h-3 w-3 shrink-0 text-ink-secondary" aria-hidden="true" />
          <span>Sandbox</span>
        </span>
      );
    case "local_cli":
      return (
        <span className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
          <Terminal className="h-3 w-3 shrink-0 text-ink-secondary" aria-hidden="true" />
          <span>Local CLI</span>
        </span>
      );
  }
}

export function buildTableRows(
  tracks: Track[],
  projects: Project[],
  selectedTrackId: string,
  stageFilter: StageFilter = "all"
): CurriculumRow[] {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const startHereIds = getStartHereProjectIds(tracks, projects);

  if (selectedTrackId === "all") {
    const activeRows: CurriculumRow[] = projects
      .filter((p) => stageFilter === "all" || p.stage === stageFilter)
      .map((p) => {
        const track = trackMap.get(p.track_id);
        return {
          id: p.id,
          kind: "project",
          code: track ? `T${track.number}` : p.track_id,
          title: p.title,
          trackId: p.track_id,
          projectId: p.id,
          stage: p.stage,
          isStartHere: startHereIds.has(p.id),
          prerequisites: p.builds_on.map((b) => projectMap.get(b)?.title ?? b),
          estimatedHoursLabel: `${p.estimated_hours}h`,
          exerciseCountLabel: `${p.exercises.length}`,
          runtimeTier: p.runtime_tier,
          statusLabel: "Active",
          isActive: true,
          href: `/tracks/${p.track_id}/${p.id}`,
        };
      });

    const metadataRows: CurriculumRow[] = tracks
      .filter((t) => t.status === "metadata_only")
      .map((t) => ({
        id: t.id,
        kind: "metadata_track",
        code: `T${t.number}`,
        title: t.title,
        trackId: t.id,
        prerequisites: t.builds_on_tracks.map((b) => trackMap.get(b)?.title ?? b),
        estimatedHoursLabel: "Planned",
        exerciseCountLabel: `${t.planned_projects.length} proj`,
        runtimeTier: t.planned_projects[0]?.runtime_tier,
        statusLabel: "Metadata",
        isActive: false,
        href: `/docs/tracks/${t.id}`,
      }));

    return [...activeRows, ...metadataRows];
  }

  const selectedTrack = trackMap.get(selectedTrackId);
  if (!selectedTrack) return [];

  if (selectedTrack.status === "active") {
    return projects
      .filter(
        (p) =>
          p.track_id === selectedTrack.id &&
          (stageFilter === "all" || p.stage === stageFilter)
      )
      .map((p) => ({
        id: p.id,
        kind: "project",
        code: `T${selectedTrack.number}`,
        title: p.title,
        trackId: p.track_id,
        projectId: p.id,
        stage: p.stage,
        isStartHere: startHereIds.has(p.id),
        prerequisites: p.builds_on.map((b) => projectMap.get(b)?.title ?? b),
        estimatedHoursLabel: `${p.estimated_hours}h`,
        exerciseCountLabel: `${p.exercises.length}`,
        runtimeTier: p.runtime_tier,
        statusLabel: "Active",
        isActive: true,
        href: `/tracks/${p.track_id}/${p.id}`,
      }));
  }

  return selectedTrack.planned_projects.map((pp, idx) => ({
    id: `${selectedTrack.id}-planned-${idx}`,
    kind: "planned_project",
    code: `T${selectedTrack.number}`,
    title: pp.title,
    trackId: selectedTrack.id,
    prerequisites: selectedTrack.builds_on_tracks.map(
      (b) => trackMap.get(b)?.title ?? b
    ),
    estimatedHoursLabel: "Planned",
    exerciseCountLabel: "—",
    runtimeTier: pp.runtime_tier,
    statusLabel: "Planned",
    isActive: false,
    href: `/docs/tracks/${selectedTrack.id}`,
  }));
}

export function CurriculumTable({
  rows,
  selectedId,
  onSelectRow,
}: CurriculumTableProps) {
  return (
    <div className="w-full overflow-x-auto rounded-[8px] border border-hairline bg-surface">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-hairline bg-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <th scope="col" className="px-3 py-2.5">
              Track / Deliverable
            </th>
            <th scope="col" className="hidden px-3 py-2.5 sm:table-cell">
              Stage
            </th>
            <th scope="col" className="hidden px-3 py-2.5 md:table-cell">
              Prerequisites
            </th>
            <th scope="col" className="px-3 py-2.5 text-right">
              Est.
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-right sm:table-cell">
              Exercises
            </th>
            <th scope="col" className="hidden px-3 py-2.5 lg:table-cell">
              Tier
            </th>
            <th scope="col" className="px-3 py-2.5 text-right">
              Open
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {rows.map((row) => {
            const isSelected = row.id === selectedId;
            return (
              <tr
                key={row.id}
                className={
                  isSelected
                    ? "bg-accent-subtle/60"
                    : "hover:bg-subtle/60"
                }
              >
                <td className="px-3 py-2.5 align-top">
                  <button
                    type="button"
                    onClick={() => onSelectRow(row)}
                    className="group flex w-full items-start gap-2 text-left"
                  >
                    <span className="mt-0.5 shrink-0 rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-ink-secondary">
                      {row.code}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium text-ink group-hover:text-accent">
                        {row.title}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                        {row.isActive ? (
                          <CheckCircle2 className="h-3 w-3 text-accent" aria-hidden="true" />
                        ) : (
                          <CircleDashed className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                        )}
                        <span>{row.statusLabel}</span>
                        {row.stage ? (
                          <span className="sm:hidden">
                            <StageBadge stage={row.stage} compact />
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </td>
                <td className="hidden px-3 py-2.5 align-top sm:table-cell">
                  <div className="flex flex-wrap items-center gap-1">
                    {row.stage ? <StageBadge stage={row.stage} compact /> : <span className="font-mono text-[11px] text-ink-muted">—</span>}
                    {row.isStartHere ? <StartHereBadge /> : null}
                  </div>
                </td>
                <td className="hidden px-3 py-2.5 align-top text-xs text-ink-secondary md:table-cell">
                  {row.prerequisites.length > 0
                    ? row.prerequisites.join(", ")
                    : "None (entry point)"}
                </td>
                <td className="px-3 py-2.5 text-right align-top font-mono text-xs tabular-nums text-ink-secondary">
                  {row.estimatedHoursLabel}
                </td>
                <td className="hidden px-3 py-2.5 text-right align-top font-mono text-xs tabular-nums text-ink-secondary sm:table-cell">
                  {row.exerciseCountLabel}
                </td>
                <td className="hidden px-3 py-2.5 align-top lg:table-cell">
                  <RuntimeTierBadge tier={row.runtimeTier} />
                </td>
                <td className="px-3 py-2.5 text-right align-top">
                  {row.href && (
                    <Link
                      href={row.href}
                      aria-label={`Open ${row.title}`}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                    >
                      <span className="hidden sm:inline">View</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
