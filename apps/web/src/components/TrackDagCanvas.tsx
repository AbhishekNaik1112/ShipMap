"use client";

import { useEffect, useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { CheckCircle2, CircleDashed, GitBranch } from "lucide-react";
import { StageBadge, StartHereBadge } from "./StageBadge";
import type { DagLayoutEdge, DagLayoutNode, DagNodePayload } from "@/lib/dag";

interface CustomNodeData extends DagNodePayload {
  isSelected: boolean;
  onSelect: (payload: DagNodePayload) => void;
  [key: string]: unknown;
}

type ShipMapFlowNode = Node<CustomNodeData, "shipmapNode">;

function ShipMapNode({ data }: NodeProps<ShipMapFlowNode>) {
  return (
    <div className="relative">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border !border-border-strong !bg-surface"
      />
      <button
        type="button"
        onClick={() => data.onSelect(data)}
        aria-pressed={data.isSelected}
        aria-label={`${data.code}: ${data.title} (${data.statusLabel})`}
        className={`block w-[228px] rounded-[8px] border p-3 text-left transition-colors ${
          data.isSelected
            ? "border-accent bg-accent-subtle text-ink"
            : data.isContext
              ? "border-dashed border-border-strong bg-subtle text-ink-secondary hover:border-accent"
              : "border-hairline bg-surface text-ink hover:border-border-strong"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
            {data.code}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
              data.isActive
                ? "border-accent/40 bg-accent-subtle text-accent"
                : "border-hairline bg-canvas text-ink-muted"
            }`}
          >
            {data.isActive ? (
              <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            ) : (
              <CircleDashed className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            )}
            <span>{data.statusLabel}</span>
          </span>
        </div>
        <div className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-ink">
          {data.title}
        </div>
        {data.stage || data.isStartHere ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {data.isStartHere ? <StartHereBadge /> : null}
            {data.stage ? <StageBadge stage={data.stage} compact /> : null}
          </div>
        ) : null}
        <div className="mt-1.5 truncate font-mono text-[11px] tabular-nums text-ink-muted">
          {data.meta}
        </div>
      </button>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border !border-border-strong !bg-surface"
      />
    </div>
  );
}

const nodeTypes = {
  shipmapNode: ShipMapNode,
};

interface TrackDagInnerProps {
  layoutNodes: DagLayoutNode[];
  layoutEdges: DagLayoutEdge[];
  selectedId: string;
  onSelectNode: (payload: DagNodePayload) => void;
  graphKey: string;
}

function TrackDagInner({
  layoutNodes,
  layoutEdges,
  selectedId,
  onSelectNode,
  graphKey,
}: TrackDagInnerProps) {
  const { fitView } = useReactFlow();

  const nodes: ShipMapFlowNode[] = useMemo(
    () =>
      layoutNodes.map((n) => ({
        id: n.id,
        type: "shipmapNode",
        position: n.position,
        draggable: false,
        selectable: true,
        data: {
          ...n.data,
          isSelected: n.id === selectedId,
          onSelect: onSelectNode,
        },
      })),
    [layoutNodes, selectedId, onSelectNode]
  );

  const edges: Edge[] = useMemo(
    () =>
      layoutEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: "smoothstep",
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 14,
          height: 14,
          color: "var(--sm-color-border-strong)",
        },
        style: {
          stroke: "var(--sm-color-border-strong)",
          strokeWidth: 1.5,
        },
      })),
    [layoutEdges]
  );

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      fitView({ padding: 0.16, duration: prefersReduced ? 0 : 180 });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [graphKey, fitView]);

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-[8px] border border-hairline bg-canvas sm:h-[430px]">
      <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-[4px] border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-ink-secondary">
        <GitBranch className="h-3 w-3 text-accent" aria-hidden="true" />
        <span>Select any node to inspect</span>
      </div>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        minZoom={0.45}
        maxZoom={1.5}
        nodesDraggable={false}
        nodesConnectable={false}
        proOptions={{ hideAttribution: false }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1}
          color="var(--sm-color-border-hairline)"
        />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

export function TrackDagCanvas(props: TrackDagInnerProps) {
  return (
    <ReactFlowProvider>
      <TrackDagInner {...props} />
    </ReactFlowProvider>
  );
}
