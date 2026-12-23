import type { Graph } from "../shared/graph";
export function simulate(g: Graph, root: string, level = 2) {
  const reverse = new Map(g.nodes.map((n) => [n.id, [] as Graph["edges"]]));
  if (!reverse.has(root)) throw Error("Unknown service");
  for (const edge of g.edges) reverse.get(edge.target)!.push(edge);
  const events = [{ id: root, level, time: 0, cause: "" }];
  const state = new Map([[root, level]]);
  // Each vertex can increase severity at most twice, even in cycles.
  for (const event of events) {
    for (const edge of reverse.get(event.id)!) {
      const severity = edge.optional ? 1 : event.level;
      if ((state.get(edge.source) ?? 0) >= severity) continue;
      state.set(edge.source, severity);
      events.push({
        id: edge.source,
        level: severity,
        time: event.time + 1,
        cause: event.id,
      });
    }
  }
  return {
    events,
    affected: state.size,
    failed: [...state.values()].filter((x) => x === 2).length,
  };
}
