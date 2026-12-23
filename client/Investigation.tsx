import { MultiAdvice } from "./Scenario";
import { combine } from "../shared/multi";
import React, { useState, useEffect } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import {
  ScanSearch,
  Lightbulb,
  ArrowLeft,
  ArrowRight,
  Activity,
  Compass,
} from "lucide-react";
import {
  advise,
  serviceName,
  type CaseView,
  type Verdict,
} from "../shared/advisor";
import { labels, describe, type Fault } from "../shared/fault";
import type { Graph } from "../shared/graph";
import { scenario } from "../shared/engine";
import { Canvas } from "./Canvas";
import { status } from "./Timeline";
import { api } from "./api";

export function Advisor({
  g,
  root,
  fault,
  preview = false,
  legacy = false,
}: {
  g: Graph;
  root: string;
  fault: Fault;
  preview?: boolean;
  legacy?: boolean;
}) {
  const report = advise(g, root, fault);
  const name = (id: string) => serviceName(g, id);
  return (
    <div className="advice">
      <div className="rounded-xl bg-[#edf7f4] p-4">
        <small>
          {preview ? "Crash preview" : "Whole incident"} · {report.title}
        </small>
        <h2>
          {name(root)}
          {report.target && " → " + name(report.target.id)}
        </h2>
        <p>
          {legacy
            ? "This older replay stored severity only. The suggested failure type is illustrative."
            : describe(fault)}
          {fault.duration > 0 && " · recovery at " + fault.duration + "s"}
        </p>
        <div className="flex flex-wrap gap-3 mt-3 text-sm">
          <b>
            {report.affected} of {g.nodes.length} affected
          </b>
          <span>{report.failed} failed</span>
          <span>{report.affected - report.failed} degraded only</span>
        </div>
      </div>
      <h3>Impact path</h3>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        {report.chain.map((id, i) => (
          <React.Fragment key={id}>
            {i > 0 && <ArrowRight size={14} />}
            {name(id)}
          </React.Fragment>
        ))}
      </div>
      <p>{report.exposure}</p>
      <h3>First response</h3>
      <p>{report.now}</p>
      <h3>Reduce future impact</h3>
      <p>{report.later}</p>
      <p>{report.context}</p>
      <small className="block border-t border-line pt-3 mt-5">
        Rule-based suggestions for this model. Verify them before making changes
        to live systems.
      </small>
    </div>
  );
}
function Clock({ expires }: { expires: number }) {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.ceil((expires - now) / 1000));
  return (
    <code>
      {seconds
        ? Math.floor(seconds / 60) +
          ":" +
          String(seconds % 60).padStart(2, "0") +
          " left"
        : "Expired"}
    </code>
  );
}
export function Investigation({
  g,
  view,
  exit,
  retry,
}: {
  g: Graph;
  view: CaseView;
  exit: () => void;
  retry: () => void;
}) {
  const [selected, select] = useState(view.symptom),
    [hints, setHints] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [result, finish] = useState<Verdict>();
  const node = g.nodes.find((n) => n.id === selected)!;
  const name = (id: string) => serviceName(g, id);
  const states = new Map(view.observations.map((o) => [o.id, o.level]));
  async function send(action: string, data: unknown) {
    lock(true);
    warn("");
    try {
      const r = await api("cases/" + view.id + "/" + action, data);
      if (action === "hint") setHints(r.hints);
      else {
        finish(r);
        select(r.root);
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Unable to reach server");
    } finally {
      lock(false);
    }
  }
  return (
    <div className="case-screen">
      <header>
        <button onClick={exit}>
          <ArrowLeft />
          Canvas
        </button>
        <strong>
          <ScanSearch />
          Detective Mode
        </strong>
        <span className="hidden md:inline text-muted truncate">{g.name}</span>
        <span className="flex-1" />
        {result ? (
          <button className="primary" onClick={retry}>
            New case
          </button>
        ) : (
          <Clock expires={view.expires} />
        )}
      </header>
      <div className="case-space">
        <div className="case-board">
          <div className="toolbar">
            <Activity size={18} className="text-sea" />
            <b>
              {result ? "Diagnosis revealed" : "Alert at " + name(view.symptom)}
            </b>
            <span className="flex-1" />
            <small>
              {view.observations.filter((o) => o.level).length} affected
            </small>
          </div>
          <ReactFlowProvider>
            <Canvas
              g={g}
              set={() => {}}
              edit={() => {}}
              partition={() => {}}
              select={select}
              node={node}
              states={states}
              seen={
                result?.plan
                  ? combine(g, result.plan).events
                  : result
                    ? scenario(g, result.root, result.fault).events
                    : []
              }
              active
            />
          </ReactFlowProvider>
          <footer>
            <div className="transport">
              <b>Service log</b>
              <span className={"badge s" + states.get(selected)}>
                <i /> {status[states.get(selected)!]}
              </span>
            </div>
            <div className="overflow-auto">
              <b>{name(node.id)}</b>
              <p className="font-mono mt-1">
                {view.observations.find((o) => o.id === selected)?.log}
              </p>
            </div>
          </footer>
        </div>
        <aside className="p-5" key={result ? "result" : "case"}>
          {result ? (
            <>
              <small>
                RESULT · {result.seconds}s · {hints.length} hints
              </small>
              <h2 className="my-3">
                {result.serviceCorrect && result.faultCorrect
                  ? "Correct diagnosis"
                  : "Diagnosis review"}{" "}
                · {result.score}/100
              </h2>
              <p>
                Service {result.serviceCorrect ? "correct" : "incorrect"} ·
                Failure {result.faultCorrect ? "correct" : "incorrect"}
              </p>
              <h3 className="flex gap-2 my-4">
                <Compass size={18} />
                Cascade Advisor
              </h3>
              {result.plan ? (
                <MultiAdvice g={g} plan={result.plan} />
              ) : (
                <Advisor g={g} root={result.root} fault={result.fault} />
              )}
            </>
          ) : (
            <>
              <h2>Find the cause</h2>
              <p>
                {view.advanced
                  ? "Two services have simultaneous faults. Identify both in either order."
                  : "One fault triggered this incident."}{" "}
                Inspect each service log, then select the origin and the
                failure. For a broken link, choose the consumer.
              </p>
              <div className="my-4 max-h-48 overflow-auto border-y border-line py-3">
                {view.observations.map((o) => (
                  <button
                    key={o.id}
                    className={"case-node s" + o.level}
                    aria-pressed={o.id === selected}
                    onClick={() => select(o.id)}
                  >
                    <i />
                    <span className="truncate">{name(o.id)}</span>
                    <small className="ml-auto">{status[o.level]}</small>
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(
                    "submit",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                {(view.advanced ? ["", "2"] : [""]).map((suffix) => (
                  <fieldset key={suffix}>
                    {view.advanced && <legend>Failure {suffix || 1}</legend>}{" "}
                    <label>
                      Suspected service
                      <select
                        name={"service" + suffix}
                        required
                        defaultValue=""
                      >
                        <option disabled value="">
                          Choose service
                        </option>
                        {g.nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {name(n.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Suspected failure
                      <select name={"kind" + suffix} required defaultValue="">
                        <option disabled value="">
                          Choose failure
                        </option>
                        {Object.entries(labels).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </fieldset>
                ))}{" "}
                <button className="primary wide" disabled={busy}>
                  Submit diagnosis
                </button>
              </form>
              <small>
                {view.advanced
                  ? "30 per service and 20 per matched fault."
                  : "One attempt · 60 points for the service, 40 for the fault."}{" "}
                Each hint costs 10 points.
              </small>
              <button
                className="wide"
                disabled={busy || hints.length === 3}
                onClick={() => send("hint", {})}
              >
                <Lightbulb />
                Hint ({hints.length}/3)
              </button>
              {hints.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
