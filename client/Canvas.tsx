import React from "react";
import { ReactFlow, Controls, Background, MarkerType } from "@xyflow/react";
import { Database, Globe, Server, Cloud, Layers, Activity } from "lucide-react";
import type { Graph } from "../shared/graph";
import { status, type Event } from "./Timeline";
export const icons: Record<string, typeof Server> = {
  Database,
  Frontend: Globe,
  External: Cloud,
  Service: Server,
  Cache: Layers,
  Gateway: Activity,
};
export function Canvas({
  g,
  set,
  edit,
  select,
  node,
  states,
  seen,
  active,
}: {
  g: Graph;
  set: React.Dispatch<React.SetStateAction<Graph>>;
  edit: (g: Graph) => void;
  select: (id: string) => void;
  node: Graph["nodes"][number];
  states: Map<string, number>;
  seen: Event[];
  active: boolean;
}) {
  const nodes = g.nodes.map((n, i) => {
    const Icon = icons[n.type] ?? Server,
      level = states.get(n.id) || 0;
    return {
      id: n.id,
      position: { x: n.x ?? (i % 3) * 225, y: n.y ?? Math.floor(i / 3) * 128 },
      className: "s" + level + (node.id === n.id ? " chosen" : ""),
      data: {
        label: (
          <>
            <Icon size={20} />
            <span>
              {n.name}
              <small>{n.type}</small>
            </span>
            <i title={status[level]} />
          </>
        ),
      },
    };
  });
  return (
    <div className="relative min-h-0">
      <ReactFlow
        nodes={nodes}
        edges={g.edges.map((e) => {
          const hit = seen.some(
            (a) => a.id === e.source && a.cause === e.target,
          );
          return {
            ...e,
            id: e.source + ":" + e.target,
            type: "smoothstep",
            animated: hit,
            style: {
              stroke: hit ? "#f69959" : "#536686",
              strokeWidth: 2,
              strokeDasharray: e.optional ? "5 5" : undefined,
            },
            markerEnd: { type: MarkerType.ArrowClosed, color: "#849aba" },
          };
        })}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.2}
        nodesDraggable={!active}
        nodesConnectable={!active}
        onNodeClick={(_, n) => select(n.id)}
        onNodeDrag={(_, n) =>
          set((prev) => ({
            ...prev,
            nodes: prev.nodes.map((a) =>
              a.id === n.id ? { ...a, ...n.position } : a,
            ),
          }))
        }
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
        <Background color="#35425b" gap={18} />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="absolute right-5 top-1 desktop:top-4 text-xs text-slate-400 pointer-events-none">
        → Required　┄ Optional
      </div>
    </div>
  );
}
