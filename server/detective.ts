import { Router } from "express";
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { graph, type Graph } from "../shared/graph";
import { labels, supported, type Fault } from "../shared/fault";
import { combine, type Plan } from "../shared/multi";
import { serviceName, type CaseView, type Verdict } from "../shared/advisor";

const evidence: Record<Fault["kind"], string> = {
  crash: "Process stopped unexpectedly. Health probe refused the connection.",
  latency:
    "Requests completed in 1,500 ms. Deadline 2,000 ms. No requests dropped.",
  timeout: "No response before the 3 s deadline. Pending requests cancelled.",
  partition:
    "Dependency route unreachable. Remote health probe succeeds from another host.",
  cpu: "CPU reached 98% for 3 s. Worker queue stalled.",
  rate: "HTTP 429 on 30% of requests. Retry-After header received.",
};
function candidates(g: Graph, id: string) {
  const type = g.nodes.find((n) => n.id === id)!.type;
  const choices: Fault[] = [
    { kind: "crash", duration: 0 },
    { kind: "latency", duration: 0, delay: 1500, deadline: 2000 },
    { kind: "timeout", duration: 0, wait: 3 },
    { kind: "cpu", duration: 0, usage: 98 },
    { kind: "rate", duration: 0, rejected: 30 },
  ];
  const links = g.edges.filter((e) => e.source === id);
  if (links.length)
    choices.push({
      kind: "partition",
      target: links[randomInt(links.length)].target,
      duration: 0,
    });
  return choices.filter((f) => supported(type, f.kind));
}
type Session = {
  plan: Plan;
  view: CaseView;
  root: string;
  fault: Fault;
  started: number;
  hints: string[];
  used: number;
};
export function createCase(g: Graph, advanced = false): Session {
  const ids = [...new Set(g.edges.map((e) => e.target))];
  const root = ids.length
    ? ids[randomInt(ids.length)]
    : g.nodes[randomInt(g.nodes.length)].id;
  const choices = candidates(g, root);
  const fault = choices[randomInt(choices.length)];
  const plan: Plan = [{ root, fault, start: 0 }];
  if (advanced) {
    const others = g.nodes.filter((n) => n.id !== root);
    const second = others[randomInt(others.length)].id;
    const options = candidates(g, second);
    plan.push({
      root: second,
      fault: options[randomInt(options.length)],
      start: 0,
    });
  }
  const { events } = combine(g, plan);
  const state = new Map(events.map((e) => [e.id, e]));
  const observations = g.nodes.map(({ id }) => {
    const e = state.get(id);
    const local = plan.find((p) => p.root === id);
    const log = !e
      ? "Health check passed. No dependency errors."
      : local
        ? evidence[local.fault.kind]
        : "Dependency check " +
          (e.level === 2 ? "failed" : "slow or partially available") +
          " for " +
          serviceName(g, e.cause) +
          ". Local process healthy.";
    return { id, level: e?.level ?? 0, log };
  });
  const started = Date.now();
  const view = {
    ...(advanced ? { advanced: true } : {}),
    id: randomUUID(),
    observations,
    symptom: events.at(-1)!.id,
    expires: started + 15 * 60_000,
  };
  return {
    view,
    plan,
    root,
    fault,
    started,
    used: 0,
    hints: [
      "Follow arrows from the symptom toward its dependencies. Look for a local error rather than a caller reporting a dependency problem.",
      "Inspect services of type " +
        g.nodes.find((n) => n.id === root)!.type +
        ".",
      "Look for " + plan.map((p) => labels[p.fault.kind]).join(" and ") + ".",
    ],
  };
}
export const detective = Router();
const cases = new Map<string, Session>();
detective.post("/", (req, res) => {
  const g = graph.parse(req.body);
  for (const [id, s] of cases)
    if (s.view.expires <= Date.now()) cases.delete(id);
  if (cases.size >= 100) cases.delete(cases.keys().next().value!);
  const advanced = req.query.mode === "advanced";
  if (advanced && g.nodes.length < 2)
    return res
      .status(400)
      .json({ error: "Choose a graph with at least two services" });
  const s = createCase(g, advanced);
  cases.set(s.view.id, s);
  res.json(s.view);
});
detective.post("/:id/:action", (req, res) => {
  const s = cases.get(req.params.id);
  if (!s || s.view.expires <= Date.now()) {
    cases.delete(req.params.id);
    return res
      .status(410)
      .json({ error: "Investigation expired. Start a new case." });
  }
  if (req.params.action === "hint") {
    s.used = Math.min(s.used + 1, s.hints.length);
    return res.json({ hints: s.hints.slice(0, s.used) });
  }
  if (req.params.action !== "submit")
    return res.status(404).json({ error: "Unknown action" });

  const kind = z.enum(Object.keys(labels) as [string, ...string[]]);
  const basic = z.strictObject({ service: z.string(), kind });
  const answers =
    s.plan.length === 2
      ? (() => {
          const a = basic
            .extend({ service2: z.string(), kind2: kind })
            .parse(req.body);
          return [a, { service: a.service2, kind: a.kind2 }];
        })()
      : [basic.parse(req.body)];
  if (
    new Set(answers.map((a) => a.service)).size !== answers.length ||
    answers.some((a) => !s.view.observations.some((n) => n.id === a.service))
  )
    return res
      .status(400)
      .json({ error: "Choose distinct services on the canvas" });
  const services = answers.filter((a) =>
    s.plan.some((p) => p.root === a.service),
  ).length;
  const faults = answers.filter((a) =>
    s.plan.some(
      (p) =>
        (answers.length === 1 || p.root === a.service) &&
        p.fault.kind === a.kind,
    ),
  ).length;
  const result: Verdict = {
    root: s.root,
    fault: s.fault,
    ...(answers.length === 2 ? { plan: s.plan } : {}),
    serviceCorrect: services === answers.length,
    faultCorrect: faults === answers.length,
    seconds: Math.floor((Date.now() - s.started) / 1000),
    score: Math.max(
      0,
      (services * 60 + faults * 40) / answers.length - s.used * 10,
    ),
  };
  cases.delete(req.params.id);
  res.json(result);
});
