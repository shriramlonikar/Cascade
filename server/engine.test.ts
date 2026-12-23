import { it, expect } from "vitest";
import { simulate } from "./engine";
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
