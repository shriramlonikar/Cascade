import { it, expect } from "vitest";
import { simulate } from "../shared/engine";
import { demo } from "../client/discovery";
import { graph } from "../shared/graph";
it("limits a database crash to its consumers", () => {
  const r = simulate(demo, "db");
  expect(r.events.map((e) => e.id)).toEqual([
    "db",
    "stock",
    "orders",
    "api",
    "web",
  ]);
  expect(r.failed).toBe(5);
  expect(simulate(demo, "db")).toEqual(r);
});
it("degrades optional consumers", () =>
  expect(simulate(demo, "redis")).toMatchObject({ failed: 1, affected: 4 }));
it("handles cycles and escalation through longer required paths", () => {
  const g = graph.parse({
    ...demo,
    edges: [
      ...demo.edges,
      { source: "web", target: "db", optional: true },
      { source: "db", target: "web" },
    ],
  });
  expect(
    simulate(g, "db")
      .events.filter((e) => e.id === "web")
      .map((e) => e.level),
  ).toEqual([1, 2]);
});
it("rejects malformed edges", () =>
  expect(
    graph.safeParse({ ...demo, edges: [{ source: "x", target: "api" }] })
      .success,
  ).toBe(false));
it("rejects missing roots", () =>
  expect(() => simulate(demo, "unknown")).toThrow());
it("keeps latency below failure", () =>
  expect(simulate(demo, "db", 1).failed).toBe(0));
it("merges simultaneous competing signals independently of input order", () => {
  const edges = [
    { source: "auth", target: "db" },
    { source: "orders", target: "db" },
    { source: "api", target: "auth", optional: true },
    { source: "api", target: "orders" },
    { source: "web", target: "api" },
  ];
  const run = () => simulate(graph.parse({ ...demo, edges }), "db");
  const forward = run();
  expect(forward.events.filter((e) => e.id === "api")).toEqual([
    { id: "api", level: 2, time: 2, cause: "orders" },
  ]);
  expect(forward.failed).toBe(5);
  edges.reverse();
  expect(run()).toEqual(forward);
});

import { scenario } from "../shared/engine";
import type { Fault } from "../shared/fault";
const run = (f: Fault, root = "orders") => scenario(demo, root, f);
it("keeps service crash compatible with the immediate failure graph", () => {
  expect(run({ kind: "crash", duration: 0 }).events.map((e) => e.id)).toEqual([
    "orders",
    "api",
    "web",
  ]);
});
it("uses the latency deadline inclusively", () => {
  const slow = {
    kind: "latency",
    delay: 1999,
    deadline: 2000,
    duration: 0,
  } as const;
  expect(run(slow).failed).toBe(0);
  expect(
    run({ ...slow, delay: 2000 })
      .events.filter((e) => e.level === 2)
      .map((e) => e.time),
  ).toEqual([2, 3, 4]);
});
it("times out after waiting and allows recovery before the deadline", () => {
  const f = { kind: "timeout", duration: 0, wait: 3 } as const;
  expect(
    run(f)
      .events.filter((e) => e.id === "orders")
      .map((e) => [e.time, e.level]),
  ).toEqual([
    [0, 1],
    [3, 2],
  ]);
  const short = run({ ...f, duration: 2 });
  expect(short.failed).toBe(0);
  expect(short.events.map((e) => [e.id, e.time, e.level])).toEqual([
    ["orders", 0, 1],
    ["api", 1, 1],
    ["api", 2, 0],
    ["orders", 2, 0],
  ]);
});
it("isolates one partitioned dependency and respects optional links", () => {
  const p = { kind: "partition", duration: 0, target: "stock" } as const;
  expect(run(p).events.map((e) => e.id)).toEqual(["orders", "api", "web"]);
  expect(run({ ...p, target: "redis" }, "auth")).toMatchObject({
    affected: 3,
    failed: 0,
  });
  expect(() => run({ ...p, target: "db" })).toThrow();
});
it("escalates CPU overload only at saturation", () => {
  const cpu = { kind: "cpu", usage: 94, duration: 0 } as const;
  expect(run(cpu).failed).toBe(0);
  expect(
    run({ ...cpu, usage: 95 }).events.find((e) => e.level === 2)?.time,
  ).toBe(3);
});
it("distinguishes partial and full rate limiting", () => {
  const limit = { kind: "rate", duration: 0, rejected: 99 } as const;
  expect(run(limit).failed).toBe(0);
  expect(run({ ...limit, rejected: 100 }).failed).toBe(3);
});
it("recovers each affected node once in a cycle", () => {
  const g = graph.parse({
    ...demo,
    edges: [...demo.edges, { source: "orders", target: "web" }],
  });
  const f = { kind: "timeout", duration: 8, wait: 1 } as const;
  const r = scenario(g, "orders", f);
  expect(r.events.filter((e) => !e.level)).toHaveLength(3);
  expect(r).toEqual(
    scenario({ ...g, edges: [...g.edges].reverse() }, "orders", f),
  );
});
