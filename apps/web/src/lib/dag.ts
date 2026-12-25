import type { CurriculumData, Project, Track } from "./types";

export interface DagNodePayload {
  kind: "track" | "project" | "planned_project";
  id: string;
  title: string;
  code: string;
  statusLabel: string;
  isActive: boolean;
  isContext?: boolean;
  meta: string;
  trackId: string;
  projectId?: string;
}

export interface DagLayoutNode {
  id: string;
  position: { x: number; y: number };
  data: DagNodePayload;
}

export interface DagLayoutEdge {
  id: string;
  source: string;
  target: string;
  animated?: boolean;
  label?: string;
}

function computeTopologicalRanks(
  ids: string[],
  depsById: Map<string, string[]>
): Map<string, number> {
  const ranks = new Map<string, number>();

  function getRank(id: string, visiting: Set<string>): number {
    if (ranks.has(id)) return ranks.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const deps = depsById.get(id) ?? [];
    let maxParent = -1;
    for (const dep of deps) {
      if (depsById.has(dep)) {
        maxParent = Math.max(maxParent, getRank(dep, visiting));
      }
    }
    visiting.delete(id);
    const rank = maxParent + 1;
    ranks.set(id, rank);
    return rank;
  }

  for (const id of ids) {
    getRank(id, new Set());
  }
  return ranks;
}

export function buildAllTracksDag(data: CurriculumData): {
  nodes: DagLayoutNode[];
  edges: DagLayoutEdge[];
} {
  const depsById = new Map<string, string[]>();
  for (const t of data.tracks) {
    depsById.set(t.id, t.builds_on_tracks);
  }
  const ranks = computeTopologicalRanks(
    data.tracks.map((t) => t.id),
    depsById
  );

  const byRank = new Map<number, Track[]>();
  for (const t of data.tracks) {
    const r = ranks.get(t.id) ?? 0;
    const list = byRank.get(r) ?? [];
    list.push(t);
    byRank.set(r, list);
  }

  const colWidth = 280;
  const rowHeight = 112;
  const nodes: DagLayoutNode[] = [];
  const edges: DagLayoutEdge[] = [];

  for (const [rank, group] of Array.from(byRank.entries()).sort(
    (a, b) => a[0] - b[0]
  )) {
    group.sort((a, b) => a.number.localeCompare(b.number));
    const totalHeight = (group.length - 1) * rowHeight;
    const yOffset = -totalHeight / 2;

    group.forEach((track, idx) => {
      const projCount =
        track.status === "active"
          ? `${track.projects.length} project${track.projects.length === 1 ? "" : "s"}`
          : `${track.planned_projects.length} planned`;
      nodes.push({
        id: track.id,
        position: {
          x: rank * colWidth,
          y: Math.round(yOffset + idx * rowHeight),
        },
        data: {
          kind: "track",
          id: track.id,
          code: `TRACK ${track.number}`,
          title: track.title,
          statusLabel: track.status === "active" ? "Active" : "Metadata",
          isActive: track.status === "active",
          meta: `${projCount} · ${track.primary_stack.slice(0, 2).join(", ")}`,
          trackId: track.id,
        },
      });

      for (const depId of track.builds_on_tracks) {
        edges.push({
          id: `edge-${depId}->${track.id}`,
          source: depId,
          target: track.id,
        });
      }
    });
  }

  return { nodes, edges };
}

export function buildTrackDetailDag(
  data: CurriculumData,
  track: Track
): {
  nodes: DagLayoutNode[];
  edges: DagLayoutEdge[];
} {
  if (track.status === "active") {
    const projectMap = new Map<string, Project>(
      data.projects.map((p) => [p.id, p])
    );
    const trackProjects = data.projects.filter((p) => p.track_id === track.id);
    const includedIds = new Set<string>(trackProjects.map((p) => p.id));

    // Include direct prerequisite projects from other tracks for DAG context
    for (const p of trackProjects) {
      for (const dep of p.builds_on) {
        if (projectMap.has(dep)) {
          includedIds.add(dep);
        }
      }
    }

    const includedProjects = Array.from(includedIds)
      .map((id) => projectMap.get(id)!)
      .filter(Boolean);

    const depsById = new Map<string, string[]>();
    for (const p of includedProjects) {
      depsById.set(
        p.id,
        p.builds_on.filter((d) => includedIds.has(d))
      );
    }

    const ranks = computeTopologicalRanks(
      includedProjects.map((p) => p.id),
      depsById
    );
    const byRank = new Map<number, Project[]>();
    for (const p of includedProjects) {
      const r = ranks.get(p.id) ?? 0;
      const list = byRank.get(r) ?? [];
      list.push(p);
      byRank.set(r, list);
    }

    const colWidth = 300;
    const rowHeight = 120;
    const nodes: DagLayoutNode[] = [];
    const edges: DagLayoutEdge[] = [];

    for (const [rank, group] of Array.from(byRank.entries()).sort(
      (a, b) => a[0] - b[0]
    )) {
      group.sort((a, b) => a.id.localeCompare(b.id));
      const yOffset = -((group.length - 1) * rowHeight) / 2;

      group.forEach((proj, idx) => {
        const isContext = proj.track_id !== track.id;
        nodes.push({
          id: proj.id,
          position: {
            x: rank * colWidth,
            y: Math.round(yOffset + idx * rowHeight),
          },
          data: {
            kind: "project",
            id: proj.id,
            code: isContext ? `PREREQ · ${proj.track_id.slice(0, 2)}` : proj.difficulty.toUpperCase(),
            title: proj.title,
            statusLabel: isContext ? "Prerequisite" : `${proj.estimated_hours}h`,
            isActive: !isContext,
            isContext,
            meta: `${proj.exercises.length} exercises · ${proj.stack.slice(0, 2).join(", ")}`,
            trackId: proj.track_id,
            projectId: proj.id,
          },
        });

        for (const dep of proj.builds_on) {
          if (includedIds.has(dep)) {
            edges.push({
              id: `edge-${dep}->${proj.id}`,
              source: dep,
              target: proj.id,
            });
          }
        }
      });
    }

    return { nodes, edges };
  }

  // Metadata-only track: upstream tracks -> selected track -> planned projects
  const nodes: DagLayoutNode[] = [];
  const edges: DagLayoutEdge[] = [];
  const trackMap = new Map(data.tracks.map((t) => [t.id, t]));

  const deps = track.builds_on_tracks
    .map((id) => trackMap.get(id))
    .filter((t): t is Track => Boolean(t));

  const depYOffset = -((deps.length - 1) * 110) / 2;
  deps.forEach((dep, idx) => {
    nodes.push({
      id: dep.id,
      position: { x: 0, y: Math.round(depYOffset + idx * 110) },
      data: {
        kind: "track",
        id: dep.id,
        code: `TRACK ${dep.number}`,
        title: dep.title,
        statusLabel: dep.status === "active" ? "Active" : "Metadata",
        isActive: dep.status === "active",
        isContext: true,
        meta: "Upstream prerequisite",
        trackId: dep.id,
      },
    });
    edges.push({
      id: `edge-${dep.id}->${track.id}`,
      source: dep.id,
      target: track.id,
    });
  });

  nodes.push({
    id: track.id,
    position: { x: deps.length > 0 ? 300 : 0, y: 0 },
    data: {
      kind: "track",
      id: track.id,
      code: `TRACK ${track.number}`,
      title: track.title,
      statusLabel: "Planned",
      isActive: true,
      meta: `${track.planned_projects.length} planned projects`,
      trackId: track.id,
    },
  });

  const plannedX = deps.length > 0 ? 600 : 300;
  const pYOffset = -((track.planned_projects.length - 1) * 115) / 2;
  track.planned_projects.forEach((pp, idx) => {
    const pid = `${track.id}-planned-${idx}`;
    nodes.push({
      id: pid,
      position: { x: plannedX, y: Math.round(pYOffset + idx * 115) },
      data: {
        kind: "planned_project",
        id: pid,
        code: "PLANNED",
        title: pp.title,
        statusLabel: pp.runtime_tier,
        isActive: false,
        meta: pp.summary.slice(0, 72) + (pp.summary.length > 72 ? "..." : ""),
        trackId: track.id,
      },
    });
    edges.push({
      id: `edge-${track.id}->${pid}`,
      source: track.id,
      target: pid,
    });
  });

  return { nodes, edges };
}
