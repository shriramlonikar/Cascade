import type { Graph } from "./graph";
import { labels, type Fault } from "./fault";
import { scenario } from "./engine";
export function serviceName(g: Graph, id: string) {
  const n = g.nodes.find((n) => n.id === id)!;
  return g.nodes.some((other) => other.id !== id && other.name === n.name)
    ? n.name + " (" + id + ")"
    : n.name;
}
export type CaseView = {
  advanced?: boolean;
  id: string;
  observations: { id: string; level: number; log: string }[];
  symptom: string;
  expires: number;
};
export type Verdict = {
  plan?: import("./multi").Plan;
  root: string;
  fault: Fault;
  score: number;
  seconds: number;
  serviceCorrect: boolean;
  faultCorrect: boolean;
};

const actions: Record<Fault["kind"], [string, string]> = {
  crash: [
    "Check process health and recent deployments. Restore a known-good instance and verify it can serve requests.",
    "Test health checks and failover under load before relying on a standby.",
  ],
  latency: [
    "Compare response times with the deadline. Trace the slowest call before changing timeouts.",
    "Profile slow operations and budget time for each downstream call.",
  ],
  timeout: [
    "Check whether requests reach the dependency. Cancel stalled work and inspect connection pools.",
    "Bound retries with backoff and jitter. Retry writes only when safe to repeat.",
  ],
  partition: [
    "Test connectivity from the consumer. Check service discovery, routing and recent network policy changes.",
    "Test alternate routes and define how the consumer behaves during isolation.",
  ],
  cpu: [
    "Inspect CPU profiles and queue depth. Limit incoming work while capacity recovers.",
    "Load-test the hot path and set scaling thresholds below saturation.",
  ],
  rate: [
    "Respect Retry-After and slow down callers. Inspect the quota and rejection rate.",
    "Batch requests and enforce per-client budgets to prevent retry bursts.",
  ],
};
const serviceTips: Record<string, string> = {
  Database:
    "Verify database readiness and connection limits. Test replica promotion and check data consistency before redirecting writes.",
  Cache:
    "Test cache misses with bounded concurrency so fallback reads do not overload the database.",
  Gateway:
    "Isolate routes so an unavailable dependency does not block unrelated endpoints.",
  External:
    "Check provider status and quotas. Define a safe response when this integration is unavailable.",
  Frontend:
    "Check the deployed assets and provide a clear recovery state for unavailable data.",
  Service:
    "Check readiness and trace downstream calls from the affected process.",
};
export function advise(g: Graph, root: string, f: Fault) {
  const result = scenario(g, root, f);
  const service = g.nodes.find((n) => n.id === root)!;
  const target =
    f.kind === "partition" ? g.nodes.find((n) => n.id === f.target) : undefined;
  const peak = result.events.filter((e) => e.level);
  const chain: string[] = [];
  let last = peak.at(-1);
  while (last) {
    chain.unshift(last.id);
    if (last.id === root) break;
    const { cause, time } = last;
    last = peak
      .slice()
      .reverse()
      .find((e) => e.id === cause && e.time === time - 1);
  }
  const direct = g.edges.filter((e) => e.target === root);
  const optional = direct.filter((e) => e.optional).length;
  const [now, later] = actions[f.kind];
  return {
    title: labels[f.kind],
    service,
    target,
    chain,
    now,
    later,
    context: Object.hasOwn(serviceTips, service.type)
      ? serviceTips[service.type]
      : serviceTips.Service,
    exposure: direct.length
      ? direct.length +
        " direct consumers (" +
        optional +
        " optional). Check which required callers can return partial results safely."
      : "No direct consumers are modeled. Check for missing links before assuming the impact is contained.",
    affected: result.affected,
    failed: result.failed,
  };
}
