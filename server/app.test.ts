import { it, expect, vi, afterEach } from "vitest";
import { once } from "node:events";
import mongoose from "mongoose";
import { app } from "./app";
import { Design, Incident } from "./models";
import { demo } from "../client/discovery";
import { simulate } from "./engine";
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
