import { z } from "zod";
import { fault, valid } from "./fault";
import type { Graph } from "./graph";
import { scenario } from "./engine";

export const schedule = z
  .array(
    z.strictObject({
      root: z.string(),
      fault,
      start: z.number().int().min(0).max(120),
    }),
  )
  .min(1)
  .max(8);
export type Plan = z.infer<typeof schedule>;
export function allowed(g: Graph, plan: Plan) {
  return (
    new Set(plan.map((p) => p.root)).size === plan.length &&
    plan.every((p) => valid(g, p.root, p.fault))
  );
}
export const contribution = z.strictObject({
  root: z.string(),
  cause: z.string(),
  level: z.number(),
  cut: z.boolean(),
});
type Source = z.infer<typeof contribution>;
type Change = {
  id: string;
  time: number;
  level: number;
  cause: string;
  sources: Source[];
};
// Each fault owns a propagation wave. Apply all arrivals and recoveries for
// one service at the same tick before exposing its new effective severity.
export function combine(g: Graph, plan: Plan) {
  const waves = plan
    .flatMap(({ root, start, fault }) =>
      scenario(g, root, fault).events.map((e) => ({
        ...e,
        time: start + e.time,
        root,
        cut: fault.kind === "partition" && root === e.id,
      })),
    )
    .sort(
      (a, b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const live = new Map<string, Map<string, Source>>();
  const failed = new Set<string>(),
    events: Change[] = [];
  for (let i = 0; i < waves.length;) {
    const { id, time } = waves[i];
    const state = live.get(id) ?? new Map<string, Source>();
    live.set(id, state);
    do {
      const { root, level, cause, cut } = waves[i++];
      if (level) state.set(root, { root, level, cause, cut });
      else state.delete(root);
    } while (waves[i]?.id === id && waves[i].time === time);
    const sources = [...state.values()].sort(
      (a, b) =>
        b.level - a.level || (a.root < b.root ? -1 : a.root > b.root ? 1 : 0),
    );
    const level = sources[0]?.level ?? 0;
    if (level === 2) failed.add(id);
    events.push({ id, time, level, cause: sources[0]?.cause ?? "", sources });
  }
  return { events, affected: live.size, failed: failed.size };
}
// Measure prevented failed and degraded service-seconds over the same window.
export function priorities(g: Graph, plan: Plan) {
  const full = combine(g, plan);
  const end = full.events.at(-1)!.time + 1;
  function cost(events: Change[]) {
    const previous = new Map<string, number>();
    let total = 0;
    for (const e of events) {
      total += (e.level - (previous.get(e.id) ?? 0)) * (end - e.time);
      previous.set(e.id, e.level);
    }
    return total;
  }
  const baseline = cost(full.events);
  return {
    ...full,
    end,
    ranking: plan
      .map((p) => ({
        ...p,
        saved:
          baseline -
          cost(
            combine(
              g,
              plan.filter((x) => x !== p),
            ).events,
          ),
      }))
      .sort((a, b) => b.saved - a.saved),
  };
}
