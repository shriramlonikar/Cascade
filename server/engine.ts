import type { Graph } from "../shared/graph";
type Signal = { id: string; level: number; time: number; cause: string };

export function simulate(g: Graph, root: string, level = 2) {
  const reverse = new Map(g.nodes.map((n) => [n.id, [] as Graph["edges"]]));
  if (!reverse.has(root)) throw Error("Unknown service");
  for (const edge of g.edges) reverse.get(edge.target)!.push(edge);

  let wave: Signal[] = [{ id: root, level, time: 0, cause: "" }];
  const events: Signal[] = [];
  const state = new Map<string, number>();
  while (wave.length) {
    // Finalize the entire tick before propagating. Each service can escalate twice.
    for (const signal of wave) state.set(signal.id, signal.level);
    events.push(...wave);
    const next = new Map<string, Signal>();
    for (const event of wave) {
      for (const { source: id, optional } of reverse.get(event.id)!) {
        const severity = optional ? 1 : event.level;
        if ((state.get(id) ?? 0) >= severity) continue;
        const previous = next.get(id);
        if (
          !previous ||
          severity > previous.level ||
          (severity === previous.level && event.id < previous.cause)
        ) {
          next.set(id, {
            id,
            level: severity,
            time: event.time + 1,
            cause: event.id,
          });
        }
      }
    }
    wave = [...next.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
  }
  return {
    events,
    affected: state.size,
    failed: [...state.values()].filter((x) => x === 2).length,
  };
}

import { describe, valid, type Fault } from "../shared/fault";
export function scenario(g: Graph, root: string, f: Fault) {
  if (!valid(g, root, f)) throw Error("Invalid failure target");
  const edge =
    f.kind === "partition"
      ? g.edges.find((e) => e.source === root && e.target === f.target)
      : undefined;
  // Break the selected link only. Seed its consumer, never the dependency.
  const topology = edge
    ? { ...g, edges: g.edges.filter((e) => e !== edge) }
    : g;
  const immediate =
    f.kind === "crash" ||
    (edge && !edge.optional) ||
    (f.kind === "rate" && f.rejected === 100);
  const escalation =
    f.kind === "timeout"
      ? f.wait
      : f.kind === "cpu" && f.usage >= 95
        ? 3
        : f.kind === "latency" && f.delay >= f.deadline
          ? Math.ceil(f.deadline / 1000)
          : 0;
  const initial = simulate(topology, root, immediate ? 2 : 1).events;
  const later = escalation
    ? simulate(topology, root, 2).events.map((e) => ({
        ...e,
        time: e.time + escalation,
      }))
    : [];
  const changes = new Map<string, number>();
  const events: (Signal & { message?: string })[] = [];
  for (const e of [...initial, ...later].sort(
    (a, b) =>
      a.time - b.time ||
      b.level - a.level ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )) {
    if (f.duration && e.time >= f.duration) break;
    if ((changes.get(e.id) ?? 0) >= e.level) continue;
    changes.set(e.id, e.level);
    if (e.id !== root) events.push(e);
    else if (e.time === 0)
      events.push({ ...e, cause: edge?.target ?? "", message: describe(f) });
    else
      events.push({
        ...e,
        message:
          f.kind === "cpu" ? "CPU saturated" : "Request deadline reached",
      });
  }
  // The duration ends the whole simulated incident, including pending propagation.
  if (f.duration)
    for (const id of [...changes.keys()].sort()) {
      events.push({
        id,
        time: f.duration,
        level: 0,
        cause: "",
        message: "Recovered",
      });
    }
  return {
    events,
    affected: changes.size,
    failed: [...changes.values()].filter((v) => v === 2).length,
  };
}
