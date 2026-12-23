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
