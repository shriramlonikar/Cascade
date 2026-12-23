import { z } from "zod";
import { graph } from "./graph";
import { fault, valid } from "./fault";
import { simulate, scenario } from "./engine";

const event = z.object({
  id: z.string(),
  time: z.number().int().nonnegative(),
  level: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  cause: z.string(),
  message: z.string().optional(),
});
export const savedDesign = z.object({ graph, created: z.iso.datetime() });
// Treat stored timelines as untrusted. Validate the complete record before
// changing the canvas. Never replace stored events with a newly generated run.
const snapshot = savedDesign
  .extend({
    events: z.array(event).min(1).max(150),
    fault: fault.optional(),
    affected: z.number().int(),
    failed: z.number().int(),
  })
  .transform((value) => value);
// The transform gates semantic checks until all graph and field checks pass.
export const replay = snapshot.refine(
  ({ graph: g, events, fault: f, affected, failed }) => {
    const first = events[0];
    if (
      !first?.level ||
      !g.nodes.some((n) => n.id === first.id) ||
      (f && !valid(g, first.id, f))
    )
      return false;
    const expected = f
      ? scenario(g, first.id, f)
      : simulate(g, first.id, first.level);
    if (
      affected !== expected.affected ||
      failed !== expected.failed ||
      events.length !== expected.events.length
    )
      return false;
    // Legacy timelines may list independent events in a different order within a tick.
    const byTick = new Map(
      expected.events.map((e) => [e.time + ":" + e.id, e]),
    );
    return events.every((e, i) => {
      const key = e.time + ":" + e.id;
      const match = byTick.get(key);
      if (
        !match ||
        e.time !== expected.events[i].time ||
        match.level !== e.level ||
        match.cause !== e.cause
      )
        return false;
      byTick.delete(key);
      return e.message === ("message" in match ? match.message : undefined);
    });
  },
  "Inconsistent incident snapshot",
);
export type LibraryItem = z.infer<typeof savedDesign> &
  Partial<Pick<z.infer<typeof replay>, "events" | "fault">>;
export function readLibrary(tab: "history" | "designs", rows: unknown) {
  if (!Array.isArray(rows)) throw Error("Could not read saved records");
  const items: LibraryItem[] = [];
  for (const row of rows) {
    const parsed = (tab === "history" ? replay : savedDesign).safeParse(row);
    if (parsed.success) items.push(parsed.data);
  }
  return { items, skipped: rows.length - items.length };
}
