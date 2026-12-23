import React, { useLayoutEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  MarkerType,
  Position,
  useNodesState,
  useReactFlow,
  type Node,
} from "@xyflow/react";
import {
  Database,
  Globe,
  Server,
  Cloud,
  Layers,
  Network,
  Plus,
  Minus,
  Scan,
  MousePointer2,
  Hand,
} from "lucide-react";
import type { Graph } from "../shared/graph";
import { status, type Event } from "./Timeline";
export const icons: Record<string, typeof Server> = {
  Database,
  Frontend: Globe,
  External: Cloud,
  Service: Server,
  Cache: Layers,
  Gateway: Network,
};
export function Glyph({ type }: { type: string }) {
  const Icon = Object.hasOwn(icons, type) ? icons[type] : Server;
  return (
    <span className="glyph" data-type={type}>
      <Icon size={19} strokeWidth={1.8} />
    </span>
  );
}
export const fit = {
  padding: { x: "4%", top: "7%", bottom: "15%" },
  maxZoom: 1.3,
} as const;
const portrait = window.matchMedia("(max-width: 700px)");
function project(x: number, y: number, vertical: boolean) {
  return vertical ? { x: y * 1.31, y: x * 0.5 } : { x, y };
}
export function Canvas({
  g,
  set,
  edit,
  select,
  partition,
  node,
  states,
  seen,
  active,
}: {
  g: Graph;
  set: React.Dispatch<React.SetStateAction<Graph>>;
  edit: (g: Graph) => void;
  partition: (source: string, target: string) => void;
  select: (id: string) => void;
  node: Graph["nodes"][number];
  states: Map<string, number>;
  seen: Event[];
  active: boolean;
}) {
  const flow = useReactFlow();
  const [vertical, orient] = useState(portrait.matches);
  useLayoutEffect(() => {
    const change = () => {
      orient(portrait.matches);
      requestAnimationFrame(() => flow.fitView(fit));
    };
    portrait.addEventListener("change", change);
    return () => portrait.removeEventListener("change", change);
  }, [flow]);
  const [pan, hand] = useState(false);
  const [zoom, scale] = useState(100);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  // Retain Flow's measurements and transient drag positions between graph edits.
  useLayoutEffect(() => {
    setNodes((old) =>
      g.nodes.map((n, i) => {
        const previous = old.find((a) => a.id === n.id);
        const level = states.get(n.id) ?? 0;
        return {
          ...previous,
          id: n.id,
          width: 182,
          height: 74,
          position: project(
            n.x ?? Math.floor(i / 3) * 254,
            n.y ?? (i % 3) * 158,
            vertical,
          ),
          sourcePosition: vertical ? Position.Bottom : Position.Right,
          targetPosition: vertical ? Position.Top : Position.Left,
          className: "s" + level + (node.id === n.id ? " chosen" : ""),
          data: {
            label: (
              <>
                <Glyph type={n.type} />
                <span className="node-name" title={n.name}>
                  {n.name}
                  <small>{n.type}</small>
                </span>
                <i title={status[level]} />
              </>
            ),
          },
        };
      }),
    );
  }, [g.nodes, node.id, states, setNodes, vertical]);
  const edges = useMemo(
    () =>
      g.edges.map((e) => {
        const latest = [...seen].reverse().find((a) => a.id === e.source);
        const source =
          latest?.sources?.find((s) => s.cut && s.cause === e.target) ??
          latest?.sources?.find((s) => s.cause === e.target);
        const hit = latest?.sources
          ? source
            ? { level: source.level, message: source.cut }
            : undefined
          : [...seen]
              .reverse()
              .find((a) => a.id === e.source && a.cause === e.target);
        const stroke = hit
          ? hit.level === 2
            ? "#d9493f"
            : "#d88c21"
          : "#90a0ac";
        return {
          ...e,
          id: e.source + ":" + e.target,
          animated: !!hit && !hit.message,
          label: hit?.message ? "Disconnected" : undefined,
          className: hit?.message ? "cut" : hit ? "signal" : "",
          style: {
            stroke,
            strokeWidth: hit ? 2.6 : 1.7,
            strokeDasharray: e.optional && !hit ? "5 5" : undefined,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: stroke,
            width: 14,
            height: 14,
          },
        };
      }),
    [g.edges, seen],
  );
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? 0
    : 240;
  return (
    <div className="board">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        deleteKeyCode={null}
        fitView
        fitViewOptions={fit}
        minZoom={0.15}
        maxZoom={2}
        onMove={(_, v) => scale(Math.round(v.zoom * 100))}
        nodesDraggable={!active && !pan}
        nodesConnectable={!active && !pan}
        elementsSelectable={false}
        onEdgeClick={(_, e) => {
          if (!active && !pan) partition(e.source, e.target);
        }}
        onNodeClick={(_, n) => select(n.id)}
        onNodeDragStop={(_, n) => {
          select(n.id);
          set((prev) => ({
            ...prev,
            nodes: prev.nodes.map((a) =>
              a.id === n.id
                ? {
                    ...a,
                    ...(vertical
                      ? { x: n.position.y * 2, y: n.position.x / 1.31 }
                      : n.position),
                  }
                : a,
            ),
          }));
        }}
        onConnect={(c) =>
          edit({
            ...g,
            edges: [
              ...g.edges,
              { source: c.source, target: c.target, optional: false },
            ],
          })
        }
      >
        <Background color="#cdd5d9" gap={19} size={1.1} />
      </ReactFlow>
      <div className="keyline">
        <span />
        Required
        <span />
        Optional
      </div>
      <div className="tools">
        <button
          title="Select and move services"
          aria-pressed={!pan}
          onClick={() => hand(false)}
        >
          <MousePointer2 />
        </button>
        <button
          title="Pan canvas"
          aria-pressed={pan}
          onClick={() => hand(true)}
        >
          <Hand />
        </button>
        <em />
        <button
          title="Zoom out"
          onClick={() => flow.zoomOut({ duration: motion })}
        >
          <Minus />
        </button>
        <button
          title="Reset zoom"
          onClick={() => flow.zoomTo(1, { duration: motion })}
        >
          {zoom}%
        </button>
        <button
          title="Zoom in"
          onClick={() => flow.zoomIn({ duration: motion })}
        >
          <Plus />
        </button>
        <em />
        <button
          title="Fit architecture"
          onClick={() => flow.fitView({ ...fit, duration: motion })}
        >
          <Scan />
        </button>
      </div>
    </div>
  );
}
