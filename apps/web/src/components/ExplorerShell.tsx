"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Network, Table2 } from "lucide-react";
import {
  buildAllTracksDag,
  buildTrackDetailDag,
  getStartHereProjectIds,
  type DagNodePayload,
  type StageFilter,
} from "@/lib/dag";
import { CurriculumTable, buildTableRows, type CurriculumRow } from "./CurriculumTable";
import { ExercisePreviewPanel } from "./ExercisePreviewPanel";
import { TrackDagCanvas } from "./TrackDagCanvas";
import type { Concept, CurriculumData, CurriculumStage } from "@/lib/types";

interface ExplorerShellProps {
  curriculum: CurriculumData;
}

export function ExplorerShell({ curriculum }: ExplorerShellProps) {
  const [selectedTrackId, setSelectedTrackId] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<StageFilter>("all");
  const [viewMode, setViewMode] = useState<"dag" | "table">("dag");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    curriculum.projects[0]?.id ?? ""
  );
  const [selectedExerciseSlug, setSelectedExerciseSlug] = useState<string>(
    curriculum.projects[0]?.exercises[0] ?? ""
  );

  // Sync URL query param ?track= on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get("track");
    if (trackParam) {
      const matched = curriculum.tracks.find((t) => t.id === trackParam);
      if (matched) {
        setSelectedTrackId(matched.id);
        if (matched.projects[0]) {
          const proj = curriculum.projects.find(
            (p) => p.id === matched.projects[0]
          );
          if (proj) {
            setSelectedProjectId(proj.id);
            setSelectedExerciseSlug(proj.exercises[0] ?? "");
          }
        }
      }
    }
  }, [curriculum.projects, curriculum.tracks]);

  const conceptsById = useMemo(() => {
    const map: Record<string, Concept> = {};
    for (const c of curriculum.concepts) {
      map[c.id] = c;
    }
    return map;
  }, [curriculum.concepts]);

  const startHereIds = useMemo(
    () => getStartHereProjectIds(curriculum.tracks, curriculum.projects),
    [curriculum.projects, curriculum.tracks]
  );

  const stageCounts = useMemo(() => {
    const scopeProjects =
      selectedTrackId === "all"
        ? curriculum.projects
        : curriculum.projects.filter((p) => p.track_id === selectedTrackId);
    const counts: Record<StageFilter, number> = {
      all: scopeProjects.length,
      first_principles: 0,
      beginner: 0,
      intermediate: 0,
      advanced: 0,
    };
    for (const p of scopeProjects) {
      counts[p.stage] += 1;
    }
    return counts;
  }, [curriculum.projects, selectedTrackId]);

  const activeTrack = useMemo(() => {
    if (selectedTrackId === "all") {
      const selectedProj = curriculum.projects.find(
        (p) => p.id === selectedProjectId
      );
      return (
        curriculum.tracks.find((t) => t.id === selectedProj?.track_id) ??
        curriculum.tracks[0]!
      );
    }
    return (
      curriculum.tracks.find((t) => t.id === selectedTrackId) ??
      curriculum.tracks[0]!
    );
  }, [curriculum.projects, curriculum.tracks, selectedProjectId, selectedTrackId]);

  const activeProject = useMemo(() => {
    if (activeTrack.status !== "active") return undefined;
    const bySelected = curriculum.projects.find(
      (p) =>
        p.id === selectedProjectId &&
        p.track_id === activeTrack.id &&
        (stageFilter === "all" || p.stage === stageFilter)
    );
    if (bySelected) return bySelected;
    const byStage = curriculum.projects.find(
      (p) =>
        p.track_id === activeTrack.id &&
        (stageFilter === "all" || p.stage === stageFilter)
    );
    if (byStage) return byStage;
    return curriculum.projects.find((p) => p.track_id === activeTrack.id);
  }, [activeTrack, curriculum.projects, selectedProjectId, stageFilter]);

  const activeExercises = useMemo(() => {
    if (!activeProject) return [];
    return curriculum.exercises
      .filter((e) => e.project_id === activeProject.id)
      .sort((a, b) => a.order - b.order);
  }, [activeProject, curriculum.exercises]);

  const dagGraph = useMemo(() => {
    if (selectedTrackId === "all") {
      return buildAllTracksDag(curriculum, stageFilter);
    }
    return buildTrackDetailDag(curriculum, activeTrack, stageFilter);
  }, [activeTrack, curriculum, selectedTrackId, stageFilter]);

  const tableRows = useMemo(
    () =>
      buildTableRows(
        curriculum.tracks,
        curriculum.projects,
        selectedTrackId,
        stageFilter
      ),
    [curriculum.projects, curriculum.tracks, selectedTrackId, stageFilter]
  );

  function handleSelectStage(nextStage: StageFilter) {
    setStageFilter(nextStage);
    const scopeProjects =
      selectedTrackId === "all"
        ? curriculum.projects
        : curriculum.projects.filter((p) => p.track_id === selectedTrackId);
    const match =
      nextStage === "all"
        ? scopeProjects[0]
        : scopeProjects.find((p) => p.stage === nextStage);
    if (match) {
      setSelectedProjectId(match.id);
      setSelectedExerciseSlug(match.exercises[0] ?? "");
    }
  }

  function handleSelectTrack(trackId: string) {
    setSelectedTrackId(trackId);
    if (trackId === "all") {
      return;
    }
    const track = curriculum.tracks.find((t) => t.id === trackId);
    if (track && track.projects.length > 0) {
      const trackProjs = curriculum.projects.filter(
        (p) => p.track_id === track.id
      );
      const match =
        stageFilter === "all"
          ? trackProjs.find((p) => p.stage === "first_principles") ??
            trackProjs.find((p) => p.stage === "beginner") ??
            trackProjs[0]
          : trackProjs.find((p) => p.stage === stageFilter) ?? trackProjs[0];
      if (match) {
        setSelectedProjectId(match.id);
        setSelectedExerciseSlug(match.exercises[0] ?? "");
      }
    }
  }

  const handleSelectDagNode = useCallback(
    (payload: DagNodePayload) => {
      if (payload.kind === "track") {
        setSelectedTrackId(payload.trackId);
        const track = curriculum.tracks.find((t) => t.id === payload.trackId);
        if (track?.projects[0]) {
          const proj = curriculum.projects.find(
            (p) => p.id === track.projects[0]
          );
          if (proj) {
            setSelectedProjectId(proj.id);
            setSelectedExerciseSlug(proj.exercises[0] ?? "");
          }
        }
      } else if (payload.kind === "project" && payload.projectId) {
        const proj = curriculum.projects.find((p) => p.id === payload.projectId);
        if (proj) {
          setSelectedTrackId(proj.track_id);
          setSelectedProjectId(proj.id);
          setSelectedExerciseSlug(proj.exercises[0] ?? "");
        }
      }
    },
    [curriculum.projects, curriculum.tracks]
  );

  function handleSelectTableRow(row: CurriculumRow) {
    if (row.kind === "project" && row.projectId) {
      const proj = curriculum.projects.find((p) => p.id === row.projectId);
      if (proj) {
        setSelectedProjectId(proj.id);
        setSelectedExerciseSlug(proj.exercises[0] ?? "");
      }
    } else if (row.kind === "metadata_track") {
      setSelectedTrackId(row.trackId);
    }
  }

  const selectedDagNodeId =
    selectedTrackId === "all"
      ? activeTrack.id
      : activeProject?.id ?? activeTrack.id;

  const selectedTableRowId =
    activeProject?.id ?? activeTrack.id;

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
      {/* Direct thesis header paired immediately with explorer controls */}
      <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-4 lg:flex-row lg:items-end">
        <div className="max-w-3xl">
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            AI does not teach on ShipMap.
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
            Build real software and AI systems in sequential, testable steps—grounded
            in human-authored books, RFCs, official specifications, and production
            open-source codebases.
          </p>
        </div>

        <div
          role="group"
          aria-label="Curriculum display mode"
          className="inline-flex shrink-0 self-start rounded-[6px] border border-hairline bg-surface p-0.5 lg:self-end"
        >
          <button
            type="button"
            onClick={() => setViewMode("dag")}
            aria-pressed={viewMode === "dag"}
            className={`inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "dag"
                ? "bg-accent text-accent-ink"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Graph View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            aria-pressed={viewMode === "table"}
            className={`inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "table"
                ? "bg-accent text-accent-ink"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Curriculum Table</span>
          </button>
        </div>
      </section>

      {/* Interactive Track Selector */}
      <section aria-label="Track selector">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectTrack("all")}
            aria-pressed={selectedTrackId === "all"}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              selectedTrackId === "all"
                ? "border-accent bg-accent-subtle text-accent"
                : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
            }`}
          >
            <span>All Tracks (Overview)</span>
          </button>

          {curriculum.tracks.map((track) => {
            const isSelected = selectedTrackId === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => handleSelectTrack(track.id)}
                aria-pressed={isSelected}
                className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-accent bg-accent-subtle text-accent"
                    : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                }`}
              >
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  {track.number}
                </span>
                <span>{track.title}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Stage Stepper / Filter */}
      <section aria-label="Stage filter" className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          Stage:
        </span>
        {(
          [
            { id: "all", label: "All Stages" },
            { id: "first_principles", label: "0. First Principles" },
            { id: "beginner", label: "1. Beginner" },
            { id: "intermediate", label: "2. Intermediate" },
            { id: "advanced", label: "3. Advanced" },
          ] as Array<{ id: StageFilter; label: string }>
        ).map((stageItem) => {
          const isSelected = stageFilter === stageItem.id;
          return (
            <button
              key={stageItem.id}
              type="button"
              onClick={() => handleSelectStage(stageItem.id)}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                isSelected
                  ? "border-accent bg-accent-subtle text-accent"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              <span>{stageItem.label}</span>
              <span className="rounded-[4px] border border-hairline bg-canvas px-1 py-0 font-mono text-[10px] tabular-nums text-ink-muted">
                {stageCounts[stageItem.id as CurriculumStage | "all"]}
              </span>
            </button>
          );
        })}
      </section>

      {/* Active View: React Flow DAG or High-Density Curriculum Table */}
      <section aria-label={viewMode === "dag" ? "Track dependency graph" : "Curriculum table"}>
        {viewMode === "dag" ? (
          <TrackDagCanvas
            layoutNodes={dagGraph.nodes}
            layoutEdges={dagGraph.edges}
            selectedId={selectedDagNodeId}
            onSelectNode={handleSelectDagNode}
            graphKey={`${selectedTrackId}-${stageFilter}`}
          />
        ) : (
          <CurriculumTable
            rows={tableRows}
            selectedId={selectedTableRowId}
            onSelectRow={handleSelectTableRow}
          />
        )}
      </section>

      {/* Live Selectable Exercise Preview */}
      <ExercisePreviewPanel
        track={activeTrack}
        project={activeProject}
        exercises={activeExercises}
        selectedExerciseSlug={selectedExerciseSlug}
        onSelectExercise={setSelectedExerciseSlug}
        conceptsById={conceptsById}
        isStartHere={activeProject ? startHereIds.has(activeProject.id) : false}
      />
    </main>
  );
}
