import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { graph } from "../shared/graph";
import { simulate } from "./engine";
const app = express();
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27019/cascade",
);
const Incident = mongoose.model(
  "Incident",
  new mongoose.Schema({
    graph: Object,
    events: Array,
    created: Date,
    affected: Number,
    failed: Number,
  }),
);
const Design = mongoose.model(
  "Design",
  new mongoose.Schema({ graph: Object, created: Date }),
);
app.use(express.json({ limit: "128kb" }));
app.get("/api/health", (_, res) =>
  res.json({ connected: mongoose.connection.readyState === 1 }),
);
app.get("/api/history", async (_, res) =>
  res.json(await Incident.find().sort({ created: -1 }).limit(30)),
);
app.get("/api/designs", async (_, res) =>
  res.json(await Design.find().sort({ created: -1 }).limit(30)),
);
app.post("/api/designs", async (req, res) =>
  res
    .status(201)
    .json(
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
  res
    .status(201)
    .json(
      await Incident.create({
        graph: g,
        ...simulate(g, root, level),
        created: new Date(),
      }),
    );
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
if (process.argv.includes("--production"))
  app.use(express.static("client/dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({
        root: "client",
        server: { middlewareMode: true, fs: { allow: [process.cwd()] } },
      })
    ).middlewares,
  );
app.listen(5173, "127.0.0.1", () =>
  console.log("Cascade http://127.0.0.1:5173"),
);
