import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ReactFlow,
  Controls,
  Background,
  MarkerType,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Layers,
  Database,
  Globe,
  Server,
  Cloud,
  Zap,
  Plus,
  History,
  FolderOpen,
  Download,
  Save,
  Activity,
  RotateCcw,
  Play,
  Pause,
  Trash2,
  X,
  ChartNoAxesColumn,
  ChevronRight,
} from "lucide-react";
import { demo, discover } from "./discovery";
import { graph, type Graph } from "../shared/graph";
import "./style.css";
type Event = { id: string; time: number; level: number; cause: string };
type Run = { graph: Graph; events: Event[]; created: string };
type Risk = { name: string; failed: number; affected: number; id: string };
const status = ["Healthy", "Degraded", "Failed"];
const icons: Record<string, typeof Server> = {
  Database,
  Frontend: Globe,
  External: Cloud,
  Service: Server,
  Cache: Layers,
  Gateway: Activity,
};
async function api(path: string, data?: unknown) {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const json = await r.json();
  if (!r.ok) throw Error(json.error);
  return json;
}
function App() {
  const [g, set] = useState(demo),
    [selected, select] = useState("db"),
    [events, log] = useState<Event[]>([]),
    [time, seek] = useState(0),
    [playing, play] = useState(false);
  const [mode, show] = useState(""),
    [message, tell] = useState(""),
    [fault, choose] = useState(2),
    [saved, list] = useState<Run[]>([]),
    [risk, rank] = useState<Risk[]>([]);
  const [evidence, info] = useState(new Map<string, string>()),
    [review, confirm] = useState(false),
    [busy, lock] = useState(false);
  const flow = useReactFlow();
  const end = events.at(-1)?.time ?? 0,
    active = events.length > 0;
  useEffect(() => {
    if (!playing) return;
    if (time >= end) {
      play(false);
      return;
    }
    const t = setTimeout(() => seek(time + 1), 950);
    return () => clearTimeout(t);
  }, [playing, time, end]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => tell(""), 5000);
      return () => clearTimeout(t);
    }
  }, [message]);
  const seen = events.filter((e) => e.time <= time);
  const states = new Map(seen.map((e) => [e.id, e.level]));
  const node = g.nodes.find((n) => n.id === selected) ?? g.nodes[0];
  const name = (id: string) => g.nodes.find((n) => n.id === id)?.name;
  const incoming = g.edges.filter((e) => e.target === node.id);
  const outgoing = g.edges.filter((e) => e.source === node.id);
  function restore() {
    log([]);
    seek(0);
    play(false);
  }
  function load(
    data: Graph,
    history: Event[] = [],
    found = new Map<string, string>(),
  ) {
    const next = graph.parse(data);
    set(next);
    select(history[0]?.id ?? next.nodes[0].id);
    restore();
    log(history);
    play(!!history.length);
    show("");
    info(found);
    confirm(!!found.size);
    setTimeout(() => flow.fitView({ padding: 0.12 }), 120);
  }
  function edit(next: Graph) {
    const result = graph.safeParse(next);
    if (result.success) set(result.data);
    else
      tell(
        "Invalid change. Check for duplicate or missing services, self-links and size limits.",
      );
  }
  async function task(fn: () => Promise<void>) {
    lock(true);
    try {
      await fn();
    } catch (err) {
      tell(err instanceof Error ? err.message : "Action failed");
    } finally {
      lock(false);
    }
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(g, null, 2)], { type: "application/json" }),
    );
    a.download = "cascade.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  function read(files: File[], folder: boolean) {
    if (!files.length) return;
    task(async () => {
      if (folder) {
        const { g, found } = await discover(files);
        load(g, [], found);
      } else {
        if (files[0].size > 128000) throw Error("JSON too large");
        load(JSON.parse(await files[0].text()));
      }
    });
  }
  function library(tab: string) {
    task(async () => {
      list(await api(tab));
      show(tab);
    });
  }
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
    <main>
      <header>
        <strong>
          <Layers />
          Cascade
        </strong>
        <b>Simulator</b>
        <button onClick={() => library("history")}>
          <History />
          History
        </button>
        <span className="fill" />
        <button onClick={() => library("designs")}>
          <FolderOpen />
          Saved
        </button>
        <button onClick={() => show("Import")}>Import</button>
        <button title="Export JSON" onClick={download}>
          <Download />
        </button>
        <button
          className="primary"
          disabled={review}
          onClick={() =>
            task(async () => {
              await api("designs", g);
              tell("Architecture saved");
            })
          }
        >
          <Save />
          Save
        </button>
      </header>
      <section>
        <article>
          <nav>
            <button
              title="Rename architecture"
              disabled={active}
              onClick={() => {
                const name = prompt("Architecture name", g.name);
                if (name) edit({ ...g, name });
              }}
            >
              {g.name} ▾
            </button>
            <small>{g.nodes.length} services</small>
            <span className="fill" />
            <button disabled={active} onClick={() => show("Add service")}>
              <Plus />
              Service
            </button>
            <button
              disabled={review}
              onClick={() =>
                task(async () => {
                  rank(await api("risk", g));
                  show("Failure analysis");
                })
              }
            >
              <ChartNoAxesColumn />
              Analyze all
            </button>
          </nav>
          <div className="canvas">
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
            <div className="legend">→ Required　┄ Optional</div>
          </div>
          <footer>
            <div className="line">
              <b>Event timeline</b>
              <span className="fill" />
              <button
                disabled={!active}
                onClick={() => {
                  if (time === end) seek(0);
                  play(!playing);
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <input
                aria-label="Replay time"
                type="range"
                min="0"
                max={end}
                value={time}
                disabled={!end}
                onChange={(e) => {
                  play(false);
                  seek(+e.target.value);
                }}
              />
              T+{time}s
            </div>
            {!active && (
              <p>Ready to simulate. Select a service and inject a failure.</p>
            )}
            {[...seen].reverse().map((e, i) => (
              <div className={"event s" + e.level} key={i}>
                T+{e.time}s　 <b>{name(e.id)}</b> · {status[e.level]}{" "}
                {e.cause ? "via " + name(e.cause) : "· injected"}
              </div>
            ))}
          </footer>
        </article>
        <aside>
          <label>Service inspector</label>
          <h2>{node.name}</h2>
          <p className={"s" + (states.get(node.id) || 0)}>
            <i /> {status[states.get(node.id) || 0]} · {node.type}
          </p>
          {!active && (
            <div className="line">
              <button
                onClick={() => {
                  const name = prompt("Service name", node.name);
                  if (name)
                    edit({
                      ...g,
                      nodes: g.nodes.map((n) =>
                        n === node ? { ...n, name } : n,
                      ),
                    });
                }}
              >
                Rename
              </button>
              <button
                title="Delete service"
                disabled={g.nodes.length === 1}
                onClick={() =>
                  edit({
                    ...g,
                    nodes: g.nodes.filter((n) => n !== node),
                    edges: g.edges.filter(
                      (e) => e.source !== node.id && e.target !== node.id,
                    ),
                  })
                }
              >
                <Trash2 />
              </button>
            </div>
          )}
          <hr />
          <label>Depends on · {outgoing.length}</label>
          {outgoing.map((e) => (
            <div className="line row" key={e.target}>
              {name(e.target)}
              <span className="fill" />
              <button
                disabled={active}
                onClick={() =>
                  edit({
                    ...g,
                    edges: g.edges.map((a) =>
                      a === e ? { ...a, optional: !a.optional } : a,
                    ),
                  })
                }
              >
                {e.optional ? "Optional" : "Required"}
              </button>
              <button
                disabled={active}
                title="Disconnect"
                onClick={() =>
                  edit({ ...g, edges: g.edges.filter((a) => a !== e) })
                }
              >
                <X />
              </button>
            </div>
          ))}
          <p>
            Used by{" "}
            {incoming.map((e) => name(e.source)).join(", ") || "no services"}
          </p>
          {!active && (
            <small>
              Drag from a lower port to an upper port to connect a dependency.
            </small>
          )}
          <hr />
          {review ? (
            <>
              <label>Review inferred architecture</label>
              <p>
                One node per technology. All links are guesses. Check and edit
                before sending the graph to the local API.
              </p>
              {[...evidence].map(([k, v]) => (
                <p key={k}>
                  {k} · {v}
                </p>
              ))}
              <button className="primary wide" onClick={() => confirm(false)}>
                Confirm architecture
              </button>
            </>
          ) : active ? (
            <button className="wide" onClick={restore}>
              <RotateCcw />
              Restore all
            </button>
          ) : (
            <>
              <label>Failure type</label>
              <select value={fault} onChange={(e) => choose(+e.target.value)}>
                <option value="2">Service crash</option>
                <option value="1">High latency</option>
              </select>
              <button
                className="primary wide"
                onClick={() =>
                  task(async () => {
                    const run = await api("run", {
                      graph: g,
                      root: node.id,
                      level: fault,
                    });
                    log(run.events);
                    seek(0);
                    play(true);
                  })
                }
              >
                <Zap />
                Inject failure
              </button>
            </>
          )}
          <hr />
          <label>Blast radius</label>
          <h1>{Math.round((100 * states.size) / g.nodes.length)}%</h1>
          <progress max={g.nodes.length} value={states.size} />
          <p>
            {states.size} of {g.nodes.length} services affected
          </p>
          {status.map((s, i) => (
            <p className={"s" + i} key={s}>
              <i /> {s} ·{" "}
              {g.nodes.filter((n) => (states.get(n.id) || 0) === i).length}
            </p>
          ))}
        </aside>
      </section>
      {mode && (
        <div className="overlay">
          <div className="modal">
            <div className="line">
              <h2>{mode}</h2>
              <span className="fill" />
              <button onClick={() => show("")}>
                <X />
              </button>
            </div>
            {mode === "Import" ? (
              <>
                <p>Replaces the canvas. Save your edits first.</p>
                <label className="pick">
                  Local project folder
                  <input
                    type="file"
                    {...{ webkitdirectory: "" }}
                    multiple
                    onChange={(e) =>
                      read(Array.from(e.target.files || []), true)
                    }
                  />
                </label>
                <p>
                  Scans supported JavaScript and TypeScript imports and package
                  manifests in this browser. No source upload.
                </p>
                <label className="pick">
                  Cascade JSON
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) =>
                      read(Array.from(e.target.files || []), false)
                    }
                  />
                </label>
                <button className="wide" onClick={() => load(demo)}>
                  Commerce template
                </button>
              </>
            ) : mode === "Add service" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget),
                    id = crypto.randomUUID();
                  const n = {
                    id,
                    name: String(f.get("name")).trim(),
                    type: String(f.get("type")),
                    x: -215,
                    y: g.nodes.length * 26,
                  };
                  if (!n.name) return;
                  edit({ ...g, nodes: [...g.nodes, n] });
                  select(id);
                  show("");
                  setTimeout(() => flow.fitView(), 100);
                }}
              >
                <input
                  name="name"
                  placeholder="Service name"
                  required
                  maxLength={80}
                />
                <select name="type">
                  {Object.keys(icons).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <button className="primary">Add service</button>
              </form>
            ) : mode === "Failure analysis" ? (
              <>
                <p>
                  One simulated crash per service, ranked by failed count, then
                  total affected.
                </p>
                {risk.map((r) => (
                  <button
                    className="wide"
                    key={r.id}
                    onClick={() => {
                      select(r.id);
                      show("");
                    }}
                  >
                    {r.name}
                    <span className="fill" />
                    {r.failed} failed · {r.affected} affected
                  </button>
                ))}
              </>
            ) : (
              <>
                {!saved.length && <p>No entries yet.</p>}
                {saved.map((r, i) => (
                  <button
                    key={i}
                    className="wide"
                    onClick={() => load(r.graph, r.events)}
                  >
                    {r.graph.name} · {new Date(r.created).toLocaleString()}
                    <ChevronRight />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {busy && <div className="overlay">Working…</div>}
      {message && <div role="alert">{message}</div>}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <App />
  </ReactFlowProvider>,
);
