import { PlanPanel, MultiAdvice } from "./Scenario";
import { type Plan } from "../shared/multi";
import { valid } from "../shared/fault";
import { Advisor, Investigation } from "./Investigation";
import type { CaseView } from "../shared/advisor";
import { Compass, ScanSearch } from "lucide-react";
import { FailureForm } from "./FailureForm";
import { type Fault, labels, describe } from "../shared/fault";
import { api } from "./api";
import { Timeline, usePlayback, status, type Event } from "./Timeline";
import { Canvas, icons, Glyph, fit } from "./Canvas";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Workflow,
  Upload,
  Pencil,
  SlidersHorizontal,
  ArrowUpRight,
  CircleHelp,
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
import { readLibrary, type LibraryItem } from "../shared/replay";
type Risk = { name: string; failed: number; affected: number; id: string };
function App() {
  const [g, set] = useState(demo),
    [selected, setSelected] = useState("db");
  const [queue, setQueue] = useState<Plan>([]),
    [plan, setPlan] = useState<Plan>([]);
  const [investigation, investigate] = useState<CaseView>();
  const playback = usePlayback();
  const { states, active, start, restore } = playback;
  const [mode, show] = useState(""),
    [message, tell] = useState(""),
    [edge, pick] = useState(""),
    [edgeClick, bump] = useState(0),
    [current, record] = useState<Fault>(),
    [saved, list] = useState<LibraryItem[]>([]),
    [invalid, skip] = useState(0),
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
  function select(id: string) {
    setSelected(id);
    pick("");
  }
  function load(
    data: Graph,
    history: Event[] = [],
    found = new Map<string, string>(),
  ) {
    const next = graph.parse(data);
    set(next);
    select(history[0]?.id ?? next.nodes[0].id);
    start(history);
    setPlan([]);
    setQueue([]);
    record(undefined);
    show("");
    info(found);
    confirm(!!found.size);
    setTimeout(() => flow.fitView(fit), 120);
  }
  function edit(next: Graph) {
    const result = graph.safeParse(next);
    if (result.success) {
      pick("");
      set(result.data);
      setQueue((q) => q.filter((p) => valid(result.data, p.root, p.fault)));
    } else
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
  function library(tab: "history" | "designs") {
    task(async () => {
      const { items, skipped } = readLibrary(tab, await api(tab));
      list(items);
      skip(skipped);
      show(tab);
    });
  }
  const level = states.get(node.id) ?? 0;
  const percent = Math.round((100 * states.size) / g.nodes.length);
  function rename() {
    const value = prompt("Architecture name", g.name);
    if (value) edit({ ...g, name: value });
  }
  function launch(advanced = false) {
    task(async () => {
      const view = await api(advanced ? "cases?mode=advanced" : "cases", g);
      show("");
      investigate(view);
    });
  }
  function openAdvisor() {
    playback.play(false);
    show("Cascade Advisor");
  }
  if (investigation)
    return (
      <>
        <Investigation
          key={investigation.id}
          view={investigation}
          g={g}
          exit={() => investigate(undefined)}
          retry={() => launch(investigation.advanced)}
        />
        {busy && <div className="overlay">Working…</div>}
        {message && (
          <div role="alert" className="fixed bottom-4 left-4 bg-white p-4">
            {message}
          </div>
        )}
      </>
    );
  return (
    <main>
      <header>
        <strong>
          <svg
            width="30"
            height="30"
            viewBox="0 0 30 30"
            fill="none"
            aria-hidden="true"
          >
            <path d="M3 10 15 3 27 10 15 17Z" fill="#16b69b" />
            <path
              d="m3 14 12 7 12-7M3 20l12 7 12-7"
              stroke="#007666"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </svg>
          Cascade
        </strong>
        <span className="crumb">/</span>
        <button
          className="project"
          title="Rename architecture"
          disabled={active}
          onClick={rename}
        >
          {g.name}
          <Pencil />
        </button>
        <span className="flex-1" />
        <button onClick={() => show("Import")}>
          <Upload />
          Import
        </button>
        <button title="Export JSON" onClick={download}>
          <Download />
          <span className="hidden md:inline">Export</span>
        </button>
        <button
          className="save"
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
      <section className="workspace-layout">
        <nav>
          <button aria-current="page" onClick={() => flow.fitView(fit)}>
            <Workflow />
            Canvas
          </button>
          <button
            disabled={review}
            title={
              review
                ? "Confirm imported architecture first"
                : "Investigate this graph"
            }
            onClick={() => {
              playback.play(false);
              show("Detective Mode");
            }}
          >
            <ScanSearch />
            Investigate
          </button>
          <button disabled={review} onClick={openAdvisor}>
            <Compass />
            Advisor
          </button>
          <button onClick={() => library("designs")}>
            <FolderOpen />
            Saved
          </button>
          <button onClick={() => library("history")}>
            <History />
            History
          </button>
          <button
            title="How to use Cascade"
            onClick={() => show("Canvas guide")}
          >
            <CircleHelp />
            Guide
          </button>
        </nav>
        <article>
          <div className="toolbar">
            <div>
              <b>Architecture</b>
              <small>
                {g.nodes.length} services · {g.edges.length} connections
                {!active &&
                  queue.length > 0 &&
                  " · " + queue.length + " queued"}
              </small>
            </div>
            <span className="flex-1" />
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
            <button
              disabled={active}
              className="outline-btn"
              onClick={() => show("Add service")}
            >
              <Plus />
              Add service
            </button>
          </div>
          <Canvas
            g={g}
            set={set}
            edit={edit}
            select={select}
            partition={(source, target) => {
              bump((n) => n + 1);
              setSelected(source);
              pick(source + ":" + target);
            }}
            node={node}
            states={states}
            seen={playback.seen.filter((e) => states.has(e.id))}
            active={active || busy}
          />
          <Timeline playback={playback} name={name} />
        </article>
        <aside>
          <div className="inspector-title">
            <SlidersHorizontal />
            Inspector
          </div>
          <div className="details" key={node.id}>
            <div className="flex items-center gap-3">
              <Glyph type={node.type} />
              <div className="min-w-0 flex-1">
                <h2>{node.name}</h2>
                <small>{node.type}</small>
              </div>
              {!active && (
                <>
                  <button
                    title="Rename service"
                    onClick={() => {
                      const value = prompt("Service name", node.name);
                      if (value)
                        edit({
                          ...g,
                          nodes: g.nodes.map((n) =>
                            n === node ? { ...n, name: value } : n,
                          ),
                        });
                    }}
                  >
                    <Pencil />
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
                </>
              )}
            </div>
            <div className="stat">
              Status{" "}
              <span className={"badge s" + level}>
                <i />
                {status[level]}
              </span>
            </div>
            <div className="stat">
              Used by{" "}
              <span>
                {incoming.length
                  ? incoming.map((e) => (
                      <button key={e.source} onClick={() => select(e.source)}>
                        {name(e.source)}
                        <ArrowUpRight />
                      </button>
                    ))
                  : "None"}
              </span>
            </div>
            <div className="stat">
              Dependencies <span>{outgoing.length}</span>
            </div>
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
          </div>
          <div className="block-panel">
            {review ? (
              <>
                <label>Review inferred architecture</label>
                <p>
                  Check inferred services and dependencies. Add any missing
                  connections across packages before sending the graph to the
                  local API.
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
              <>
                <h3>
                  {plan.length
                    ? "Scenario replay"
                    : current
                      ? labels[current.kind]
                      : "Incident replay"}
                </h3>
                {current && (
                  <p>
                    {current.kind === "partition"
                      ? name(playback.seen[0]?.id) +
                        " → " +
                        name(current.target)
                      : describe(current)}{" "}
                    ·{" "}
                    {current.duration
                      ? "Recovery at " + current.duration + "s"
                      : "Manual recovery"}
                  </p>
                )}
                {plan.length > 0 && (
                  <PlanPanel g={g} plan={plan} time={playback.time} />
                )}
                {states.size === 0 && (
                  <p role="status">
                    {plan.some((p) => p.start > playback.time)
                      ? "Waiting for scheduled failure…"
                      : "All services recovered."}
                  </p>
                )}
                <button className="wide mt-3" onClick={openAdvisor}>
                  <Compass />
                  View advice
                </button>
                <div className="mt-3">
                  <button
                    className="wide"
                    onClick={() => {
                      restore();
                      pick("");
                    }}
                  >
                    <RotateCcw />
                    {states.size ? "Restore all" : "Exit replay"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <FailureForm
                  queue={(root, fault, start) => {
                    const next = queue.filter((p) => p.root !== root);
                    if (next.length >= 8)
                      return tell("Up to eight services per scenario.");
                    setQueue(
                      [...next, { root, fault, start }].sort(
                        (a, b) => a.start - b.start,
                      ),
                    );
                    requestAnimationFrame(() =>
                      document
                        .getElementById("scenario-panel")
                        ?.scrollIntoView({ block: "nearest" }),
                    );
                    tell(
                      queue.length && next.length < queue.length
                        ? "Updated queued failure"
                        : "Added to scenario. Select another service or run below.",
                    );
                  }}
                  key={JSON.stringify([node.id, edge, edgeClick, g.edges])}
                  node={node}
                  edge={edge}
                  g={g}
                  inject={(root, fault) =>
                    task(async () => {
                      const run = await api("run", { graph: g, root, fault });
                      setPlan([]);
                      record(fault);
                      start(run.events, run.persisted);
                    })
                  }
                />
                {queue.length > 0 && (
                  <PlanPanel
                    g={g}
                    plan={queue}
                    remove={(id) =>
                      setQueue(queue.filter((p) => p.root !== id))
                    }
                    run={() =>
                      task(async () => {
                        const run = await api("run", { graph: g, plan: queue });
                        record(undefined);
                        setPlan(queue);
                        start(run.events, run.persisted);
                      })
                    }
                  />
                )}
              </>
            )}
          </div>
          <div className="block-panel">
            <h3>Blast radius</h3>
            <div className="impact">
              <div className="impact-meter">
                <svg viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="43" />
                  <circle
                    cx="50"
                    cy="50"
                    r="43"
                    pathLength="100"
                    strokeDasharray={percent + " 100"}
                  />
                </svg>
                <b>{percent}%</b>
              </div>
              <div className="flex-1">
                {status.map((s, i) => (
                  <div className={"stat s" + i} key={s}>
                    <i />
                    {s}
                    <b>
                      {
                        g.nodes.filter((n) => (states.get(n.id) || 0) === i)
                          .length
                      }
                    </b>
                  </div>
                ))}
              </div>
            </div>
            <p>
              {states.size} of {g.nodes.length} services affected
            </p>
          </div>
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
            {mode === "Detective Mode" ? (
              <>
                <p>
                  Investigate a simulated outage on <b>{g.name}</b>. Explore
                  service logs and dependencies to identify the initiating
                  service and fault.
                </p>
                <p>15 minutes · One diagnosis · Three optional hints</p>
                <p>
                  Leaving the investigation ends your session. Your canvas stays
                  unchanged.
                </p>
                <button className="primary wide" onClick={() => launch()}>
                  Start investigation
                </button>
                <button
                  disabled={g.nodes.length < 2}
                  className="wide mt-3"
                  onClick={() => launch(true)}
                >
                  Advanced · Two failures
                </button>
              </>
            ) : mode === "Cascade Advisor" && active && plan.length ? (
              <MultiAdvice g={g} plan={plan} />
            ) : mode === "Cascade Advisor" ? (
              <Advisor
                g={g}
                preview={!active}
                legacy={active && !current}
                root={active ? playback.seen[0].id : node.id}
                fault={
                  current && active
                    ? current
                    : active && playback.seen[0].level === 1
                      ? {
                          kind: "latency",
                          duration: 0,
                          delay: 1500,
                          deadline: 2000,
                        }
                      : { kind: "crash", duration: 0 }
                }
              />
            ) : mode === "Canvas guide" ? (
              <>
                <p>
                  Drag services to arrange the canvas. Connect an output port to
                  an input port to add a dependency. Select a service to toggle
                  required or optional links in the inspector.
                </p>
                <p>
                  Arrows point to dependencies. Failures travel in reverse. An
                  optional dependency can degrade its consumer without taking it
                  offline.
                </p>
                <p>
                  Click a connection to set up a network partition. Inject a
                  failure and scrub the timeline. Restore all returns to
                  editing.
                </p>
              </>
            ) : mode === "Import" ? (
              <>
                <p>Replaces the canvas. Save your edits first.</p>
                <label className="pick">
                  <FolderOpen /> Local project folder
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
                  Choose the project root to include both frontend and backend.
                  Supports JavaScript, TypeScript and Python FastAPI. Files are
                  scanned in your browser without uploading source code.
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
                    x: -235,
                    y:
                      Math.max(
                        -115,
                        ...g.nodes
                          .filter((a) => a.x === -235)
                          .map((a) => a.y ?? 0),
                      ) + 115,
                  };
                  if (!n.name) return;
                  edit({ ...g, nodes: [...g.nodes, n] });
                  select(id);
                  show("");
                  setTimeout(() => flow.fitView(fit), 100);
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
                {invalid > 0 && (
                  <p role="alert" className="text-amber-800">
                    Skipped {invalid} invalid{" "}
                    {invalid === 1 ? "record" : "records"}. Check the saved data
                    or create a new snapshot.
                  </p>
                )}
                {!saved.length && !invalid && <p>No entries yet.</p>}
                {saved.map((r, i) => (
                  <button
                    key={i}
                    className="wide"
                    onClick={() => {
                      load(r.graph, r.events);
                      record(r.fault);
                      setPlan(r.plan ?? []);
                    }}
                  >
                    {r.plan && r.plan.length + " scheduled · "}
                    {r.fault && labels[r.fault.kind] + " · "}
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
          className="fixed bottom-6 left-5 z-20 rounded-xl bg-slate-800 text-white p-4 max-w-[80vw] max-h-[40vh] overflow-auto"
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
