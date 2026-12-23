import { api } from "./api";
import { Timeline, usePlayback, status, type Event } from "./Timeline";
import { Canvas, icons } from "./Canvas";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Layers,
  Zap,
  Plus,
  History,
  FolderOpen,
  Download,
  Save,
  RotateCcw,
  Trash2,
  X,
  ChartNoAxesColumn,
  ChevronRight,
} from "lucide-react";
import { demo, discover } from "./discovery";
import { graph, type Graph } from "../shared/graph";
import "./style.css";
type Run = { graph: Graph; events: Event[]; created: string };
type Risk = { name: string; failed: number; affected: number; id: string };
function App() {
  const [g, set] = useState(demo),
    [selected, select] = useState("db");
  const playback = usePlayback();
  const { states, active, start, restore } = playback;
  const [mode, show] = useState(""),
    [message, tell] = useState(""),
    [fault, choose] = useState(2),
    [saved, list] = useState<Run[]>([]),
    [risk, rank] = useState<Risk[]>([]);
  const [evidence, info] = useState(new Map<string, string>()),
    [review, confirm] = useState(false),
    [busy, lock] = useState(false);
  const flow = useReactFlow();
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => tell(""), 5000);
      return () => clearTimeout(t);
    }
  }, [message]);
  const node = g.nodes.find((n) => n.id === selected) ?? g.nodes[0];
  const name = (id: string) => g.nodes.find((n) => n.id === id)?.name;
  const incoming = g.edges.filter((e) => e.target === node.id);
  const outgoing = g.edges.filter((e) => e.source === node.id);
  function load(
    data: Graph,
    history: Event[] = [],
    found = new Map<string, string>(),
  ) {
    const next = graph.parse(data);
    set(next);
    select(history[0]?.id ?? next.nodes[0].id);
    start(history);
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
  return (
    <main>
      <header className="flex flex-wrap items-center gap-2 border-b border-divider bg-panel p-2 desktop:h-[66px] desktop:px-5 desktop:gap-2.5 [&>b]:hidden desktop:[&>b]:block [&>b]:text-blue-300">
        <strong className="flex items-center gap-2.5 text-xl font-bold tracking-tight desktop:mr-8 [&>svg]:size-7 [&>svg]:text-blue-400">
          <Layers />
          Cascade
        </strong>
        <b>Simulator</b>
        <button onClick={() => library("history")}>
          <History />
          History
        </button>
        <span className="flex-1" />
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
      <section className="desktop:grid desktop:grid-cols-[1fr_310px] desktop:h-[calc(100dvh-66px)]">
        <article className="grid min-w-0 min-h-0 grid-rows-[auto_60vh_145px] desktop:grid-rows-[58px_1fr_160px]">
          <nav className="flex items-center flex-wrap gap-2 p-2 desktop:px-5 border-b border-divider bg-[#0e1521] [&>small]:hidden desktop:[&>small]:block [&>button:first-child]:text-base [&>button:first-child]:font-semibold [&>button:first-child]:bg-transparent [&>button:first-child]:border-0 [&>button:first-child]:p-0">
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
            <span className="flex-1" />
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
          <Canvas
            g={g}
            set={set}
            edit={edit}
            select={select}
            node={node}
            states={states}
            seen={playback.seen}
            active={active || busy}
          />
          <Timeline playback={playback} name={name} />
        </article>
        <aside className="overflow-auto bg-panel p-5 border-divider border-t desktop:border-l desktop:border-t-0 wrap-anywhere">
          <label>Service inspector</label>
          <h2>{node.name}</h2>
          <p className={"s" + (states.get(node.id) || 0)}>
            <i /> {status[states.get(node.id) || 0]} · {node.type}
          </p>
          {!active && (
            <div className="flex items-center gap-2.5">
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
            <div
              className="flex items-center gap-1 my-2.5 [&>button]:p-1.5 [&>button]:text-[11px]"
              key={e.target}
            >
              {name(e.target)}
              <span className="flex-1" />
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
                Services are grouped by package. Check inferred links and add
                missing connections across packages before sending the graph to
                the local API.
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
                    start(run.events, run.persisted);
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
            <div className="flex items-center gap-2.5">
              <h2>{mode}</h2>
              <span className="flex-1" />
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
                    <span className="flex-1" />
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
      {message && (
        <div
          role="alert"
          className="fixed bottom-6 left-5 z-20 rounded-xl bg-slate-700 p-4 max-w-[80vw] max-h-[40vh] overflow-auto"
        >
          {message}
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <App />
  </ReactFlowProvider>,
);
