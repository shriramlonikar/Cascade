import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { graph } from "../shared/graph";
import { simulate } from "./engine";
import { Incident, Design } from "./models";
export const app = express();
app.use(express.json({ limit: "128kb" }));
app.get("/api/health", (_, res) =>
  res.json({ connected: mongoose.connection.readyState === 1 }),
);
for (const path of ["/api/history", "/api/designs"]) {
  app.use(path, (_, res, next) => {
    if (mongoose.connection.readyState !== 1)
      return res
        .status(503)
        .json({
          error: "Storage unavailable. Try again when MongoDB reconnects.",
        });
    next();
  });
}
app.get("/api/history", async (_, res) =>
  res.json(await Incident.find().sort({ created: -1 }).limit(30)),
);
app.get("/api/designs", async (_, res) =>
  res.json(await Design.find().sort({ created: -1 }).limit(30)),
);
app.post("/api/designs", async (req, res) =>
  res.status(201).json(
    await Design.create({
      graph: graph.parse(req.body),
      created: new Date(),
    }),
  ),
);
app.post("/api/risk", (req, res) => {
  const g = graph.parse(req.body);
  res.json(
    g.nodes
      .map((n) => {
        const { affected, failed } = simulate(g, n.id);
        return { ...n, affected, failed };
      })
      .sort((a, b) => b.failed - a.failed || b.affected - a.affected),
  );
});
app.post("/api/run", async (req, res) => {
  const {
    graph: g,
    root,
    level,
  } = z
    .object({
      graph,
      root: z.string(),
      level: z.union([z.literal(1), z.literal(2)]),
    })
    .parse(req.body);
  if (!g.nodes.some((n) => n.id === root))
    return res.status(400).json({ error: "Unknown service" });
  const result = { graph: g, ...simulate(g, root, level), created: new Date() };
  try {
    if (mongoose.connection.readyState === 1) {
      const incident = await Incident.create(result);
      return res
        .status(201)
        .json({ ...result, _id: incident._id, persisted: true });
    }
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) throw error;
    console.warn(
      "Incident write failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
  res.status(200).json({ ...result, persisted: false });
});
app.use("/api", (_, res) => res.sendStatus(404));
const errors: express.ErrorRequestHandler = (err, req, res, next) => {
  const bad =
    err instanceof z.ZodError || err.status === 400 || err.status === 413;
  res
    .status(bad ? 400 : 500)
    .json({ error: bad ? "Invalid request or architecture" : "Storage error" });
};
app.use(errors);
