import { expect, it } from "vitest";
import { demo } from "../client/discovery";
import { scenario, simulate } from "./engine";
import { readLibrary, replay } from "./replay";

const base = { graph: demo, created: "2026-01-01T12:00:00.000Z" };
const legacy = { ...base, ...simulate(demo, "db") };
const fault = { kind: "timeout", duration: 9, wait: 2 } as const;
const timed = { ...base, fault, ...scenario(demo, "db", fault) };
it("keeps valid older and timed incidents while isolating invalid records", () => {
  const bad = {
    ...legacy,
    events: [{ ...legacy.events[0], id: "missing" }],
    affected: 1,
    failed: 1,
  };
  expect(readLibrary("history", [bad, legacy, null, timed])).toEqual({
    items: [legacy, timed],
    skipped: 2,
  });
  expect(readLibrary("designs", [base])).toEqual({ items: [base], skipped: 0 });
});
it("rejects invalid snapshots before attempting playback", () => {
  for (const patch of [
    { events: [] },
    { graph: { ...demo, edges: [{ source: "missing", target: "api" }] } },
    { affected: 11 },
    { failed: 0 },
    { fault: { ...fault, wait: 1 } },
    { events: timed.events.slice(0, -1) },
    { events: [...timed.events].reverse() },
  ]) {
    expect(replay.safeParse({ ...timed, ...patch }).success).toBe(false);
  }
});
it("rejects invented nodes, times, causes and severities inside a valid event stream", () => {
  for (const change of [
    { id: "missing" },
    { time: -1 },
    { time: 1.5 },
    { cause: "pay" },
    { level: 3 },
    { level: 1 },
    { level: 0 },
  ]) {
    const events = legacy.events.map((e, i) =>
      i === 1 ? { ...e, ...change } : e,
    );
    expect(replay.safeParse({ ...legacy, events }).success).toBe(false);
  }
});
it("accepts same-tick permutations without accepting repeated nodes", () => {
  const g = {
    ...demo,
    edges: [...demo.edges, { source: "pay", target: "db", optional: false }],
  };
  const snapshot = { ...base, graph: g, ...simulate(g, "db") };
  const [root, a, b, ...rest] = snapshot.events;
  expect(
    replay.safeParse({ ...snapshot, events: [root, b, a, ...rest] }).success,
  ).toBe(true);
  expect(
    replay.safeParse({ ...snapshot, events: [root, b, b, ...rest] }).success,
  ).toBe(false);
});
it("skips dangling graph references before simulation even with a valid root", () => {
  const dangling = {
    ...legacy,
    graph: { ...demo, edges: [{ source: "api", target: "missing" }] },
  };
  expect(readLibrary("history", [dangling, legacy])).toEqual({
    items: [legacy],
    skipped: 1,
  });
});
