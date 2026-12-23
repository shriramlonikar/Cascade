import { z } from "zod";
import type { Graph } from "./graph";

export const labels = {
  crash: "Service crash",
  latency: "High latency",
  timeout: "Request timeout",
  partition: "Network partition",
  cpu: "CPU overload",
  rate: "Rate limiting",
};
const integer = (max: number, min = 1) => z.number().int().min(min).max(max);
const duration = integer(120, 0);
export const fault = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("crash"), duration }),
  z.strictObject({
    kind: z.literal("latency"),
    duration,
    delay: integer(30000),
    deadline: integer(30000),
  }),
  z.strictObject({ kind: z.literal("timeout"), duration, wait: integer(30) }),
  z.strictObject({
    kind: z.literal("partition"),
    duration,
    target: z.string().min(1).max(50),
  }),
  z.strictObject({ kind: z.literal("cpu"), duration, usage: integer(100, 80) }),
  z.strictObject({ kind: z.literal("rate"), duration, rejected: integer(100) }),
]);
export type Fault = z.infer<typeof fault>;
export function supported(type: string, kind: Fault["kind"]) {
  if (kind === "rate") return ["Gateway", "External", "Service"].includes(type);
  if (kind === "cpu") return type !== "External" && type !== "Frontend";
  return true;
}
export function valid(g: Graph, root: string, f: Fault) {
  const n = g.nodes.find((n) => n.id === root);
  return (
    !!n &&
    supported(n.type, f.kind) &&
    (f.kind !== "partition" ||
      g.edges.some((e) => e.source === root && e.target === f.target))
  );
}
export function describe(f: Fault) {
  switch (f.kind) {
    case "crash":
      return "Service unavailable";
    case "latency":
      return f.delay + " ms response · " + f.deadline + " ms deadline";
    case "timeout":
      return "Waiting for response · " + f.wait + "s deadline";
    case "partition":
      return "Dependency link cut";
    case "cpu":
      return "CPU load rising to " + f.usage + "%";
    case "rate":
      return f.rejected + "% of requests rejected (429)";
  }
}
