import { it, expect, vi, afterEach } from "vitest";
import { once } from "node:events";
import mongoose from "mongoose";
import { app } from "./app";
import { Design, Incident } from "./models";
import { demo } from "../client/discovery";
import { simulate } from "../shared/engine";
const snapshot = { graph: demo, ...simulate(demo, "db") };
afterEach(() => {
  vi.restoreAllMocks();
});
it("checks graph, timeline and totals even outside Express", async () => {
  await new Incident(snapshot).validate();
  await new Design({ graph: demo }).validate();
  await expect(
    new Design({ graph: { ...demo, nodes: [] } }).validate(),
  ).rejects.toThrow();
  for (const invalid of [
    { events: [] },
    { failed: 99 },
    { affected: 2 },
    { events: snapshot.events.slice(0, 2) },
  ]) {
    await expect(
      new Incident({ ...snapshot, ...invalid }).validate(),
    ).rejects.toThrow();
  }
});
async function request(path: string, body?: unknown) {
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No address");
    const r = await fetch(
      "http://127.0.0.1:" + address.port + "/api/" + path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    return { status: r.status, data: await r.json() };
  } finally {
    server.close();
  }
}
const payload = { graph: demo, root: "db", level: 2 };
it("runs without MongoDB and reports unavailable history", async () => {
  expect(await request("run", payload)).toMatchObject({
    status: 200,
    data: { ...snapshot, persisted: false },
  });
  expect((await request("history")).status).toBe(503);
  expect((await request("designs", demo)).status).toBe(503);
  expect((await request("run", { ...payload, root: "missing" })).status).toBe(
    400,
  );
});
it("returns the timeline if a connected database rejects a write", async () => {
  vi.spyOn(mongoose.connection, "readyState", "get").mockReturnValue(1);
  const write = vi
    .spyOn(Incident, "create")
    .mockRejectedValue(new Error("offline"));
  expect(await request("run", payload)).toMatchObject({
    status: 200,
    data: { ...snapshot, persisted: false },
  });
  expect(write).toHaveBeenCalledOnce();
});

it("rejects invalid configuration and mismatched services", async () => {
  for (const fault of [
    { kind: "cpu", usage: 110, duration: 0 },
    { kind: "rate", rejected: 10, duration: 0 },
    { kind: "partition", target: "stock", duration: 0 },
    { kind: "crash", duration: -1 },
  ]) {
    expect(
      (await request("run", { graph: demo, root: "db", fault })).status,
    ).toBe(400);
  }
});
it("verifies a saved timed failure against its configuration", async () => {
  const fault = { kind: "timeout", wait: 2, duration: 10 };
  const { data } = await request("run", { graph: demo, root: "db", fault });
  const { persisted, ...incident } = data;
  expect(persisted).toBe(false);
  await new Incident(incident).validate();
  await expect(
    new Incident({ ...incident, fault: { ...fault, wait: 3 } }).validate(),
  ).rejects.toThrow();
});
import { advise, serviceName } from "../shared/advisor";
import { createCase } from "./detective";
import { graph } from "../shared/graph";
import example from "../docs/example.json";
const imported = graph.parse(example);
it("keeps the answer on the server and grades a case only once", async () => {
  const { data: view } = await request("cases", imported);
  expect(Object.keys(view).sort()).toEqual([
    "expires",
    "id",
    "observations",
    "symptom",
  ]);
  expect(view.observations.map((o: { id: string }) => o.id)).toEqual([
    "app",
    "db",
  ]);
  const path = "cases/" + view.id;
  expect(
    (await request(path + "/submit", { service: "missing", kind: "cpu" }))
      .status,
  ).toBe(400);
  for (const count of [1, 2, 3, 3])
    expect((await request(path + "/hint", {})).data.hints).toHaveLength(count);
  const answer = { service: "db", kind: "crash" };
  const { data } = await request(path + "/submit", answer);
  expect(data.serviceCorrect).toBe(true);
  expect(data.score).toBe(data.fault.kind === "crash" ? 70 : 30);
  expect((await request(path + "/submit", answer)).status).toBe(410);
});
it("expires investigations and handles isolated services", async () => {
  const g = { ...imported, nodes: [imported.nodes[0]], edges: [] };
  const { data } = await request("cases", g);
  expect(data.symptom).toBe("app");
  vi.spyOn(Date, "now").mockReturnValue(data.expires);
  expect((await request("cases/" + data.id + "/hint", {})).status).toBe(410);
});
it("explains optional propagation, early recovery and duplicate names", () => {
  const g = structuredClone(imported);
  g.edges[0].optional = true;
  g.nodes[0].name = g.nodes[1].name;
  expect(serviceName(g, "db")).toContain("(db)");
  expect(advise(g, "db", { kind: "crash", duration: 0 })).toMatchObject({
    affected: 2,
    failed: 1,
    chain: ["db", "app"],
  });
  expect(advise(g, "db", { kind: "crash", duration: 1 }).affected).toBe(1);
});
it("explains all six fault categories on a cyclic import", () => {
  const g = {
    ...imported,
    edges: [
      ...imported.edges,
      { source: "db", target: "app", optional: false },
    ],
  };
  const faults = [
    { kind: "crash" },
    { kind: "cpu", usage: 98 },
    { kind: "timeout", wait: 3 },
    { kind: "partition", target: "db" },
    { kind: "rate", rejected: 30 },
    { kind: "latency", delay: 20, deadline: 50 },
  ] as const;
  const actions = faults.map(
    (f) => advise(g, "app", { ...f, duration: 0 }).now,
  );
  expect(new Set(actions).size).toBe(6);
  const s = createCase(g);
  expect(advise(g, s.root, s.fault).affected).toBe(
    s.view.observations.filter((o) => o.level).length,
  );
});
import { combine, priorities, type Plan } from "../shared/multi";
import { replay } from "../shared/replay";
const pair: Plan = [
  {
    root: "app",
    start: 0,
    fault: { kind: "latency", delay: 10, deadline: 20, duration: 8 },
  },
  { root: "db", start: 2, fault: { kind: "crash", duration: 4 } },
];
it("merges overlapping roots and restores the remaining severity", () => {
  const r = combine(imported, pair);
  expect(r.affected).toBe(2);
  expect(r.failed).toBe(2);
  expect(
    r.events
      .filter((e) => e.id === "app")
      .map((e) => [e.time, e.level, e.sources.length]),
  ).toEqual([
    [0, 1, 1],
    [3, 2, 2],
    [6, 1, 1],
    [8, 0, 0],
  ]);
  expect(priorities(imported, pair).ranking[0].root).toBe("db");
  expect(combine(imported, [...pair].reverse())).toEqual(r);
});
it("atomically swaps sources at the same tick", () => {
  const r = combine(imported, [{ ...pair[0], start: 6 }, pair[1]]);
  expect(
    r.events.filter((e) => e.time === 6 && e.id === "app").map((e) => e.level),
  ).toEqual([1]);
});
it("validates multi-failure API, storage and replay", async () => {
  const { data } = await request("run", { graph: imported, plan: pair });
  expect(replay.safeParse(data).success).toBe(true);
  const { persisted, ...doc } = data;
  await new Incident(doc).validate();
  data.events[0].sources = [];
  expect(replay.safeParse(data).success).toBe(false);
  await expect(new Incident(doc).validate()).rejects.toThrow();
  for (const plan of [
    [],
    [pair[0], pair[0]],
    [{ ...pair[0], start: -1 }],
    [{ ...pair[0], root: "missing" }],
  ])
    expect((await request("run", { graph: imported, plan })).status).toBe(400);
});
it("grades two distinct hidden failures in either order", async () => {
  const { data } = await request("cases?mode=advanced", imported);
  expect(data.advanced).toBe(true);
  expect(data.plan).toBeUndefined();
  const path = "cases/" + data.id + "/submit";
  const guess = { service: "db", kind: "crash", service2: "app", kind2: "cpu" };
  expect((await request(path, { ...guess, service2: "db" })).status).toBe(400);
  const { data: r } = await request(path, guess);
  expect(r.plan).toHaveLength(2);
  expect(r.serviceCorrect).toBe(true);
  expect(r.score).toBe(
    60 +
      20 *
        r.plan.filter(
          (p: Plan[number]) =>
            p.fault.kind === (p.root === "db" ? "crash" : "cpu"),
        ).length,
  );
});
