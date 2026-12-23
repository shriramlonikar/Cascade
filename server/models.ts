import { replay } from "../shared/replay";
import mongoose, { Schema } from "mongoose";
import { graph } from "../shared/graph";
import { fault, valid } from "../shared/fault";
import { scenario, simulate } from "../shared/engine";
import { isDeepStrictEqual } from "node:util";

const snapshot = {
  type: Schema.Types.Mixed,
  required: true,
  immutable: true,
  validate: {
    validator: (value: unknown) => graph.safeParse(value).success,
    message: "Invalid graph",
  },
};
const created = { type: Date, required: true, default: Date.now, index: true };
const options = { strict: "throw", bufferCommands: false } as const;
const eventSchema = new Schema(
  {
    id: { type: String, required: true },
    time: { type: Number, required: true, min: 0, validate: Number.isInteger },
    cause: { type: String, default: "" },
    level: { type: Number, required: true, enum: [0, 1, 2] },
    message: String,
    sources: Schema.Types.Mixed,
  },
  { _id: false, strict: "throw" },
);
const incidentSchema = new Schema(
  {
    graph: snapshot,
    created,
    fault: Schema.Types.Mixed,
    plan: Schema.Types.Mixed,
    events: { type: [eventSchema], required: true },
    affected: { type: Number, required: true, min: 1, max: 50 },
    failed: { type: Number, required: true, min: 0, max: 50 },
  },
  options,
);

// Validate snapshots at creation, without rewriting older timelines on read.
incidentSchema.pre("validate", function () {
  if (this.plan !== undefined) {
    if (
      !replay.safeParse({
        ...this.toObject(),
        created: this.created?.toISOString(),
      }).success
    )
      this.invalidate("plan", "Invalid scheduled incident");
    return;
  }
  const g = graph.safeParse(this.graph);
  const first = this.events?.[0];
  if (!g.success || !first || !g.data.nodes.some((n) => n.id === first.id)) {
    this.invalidate("events", "Missing or invalid root");
    return;
  }
  const parsed = fault.optional().safeParse(this.fault);
  if (
    !parsed.success ||
    (parsed.data ? !valid(g.data, first.id, parsed.data) : !first.level)
  ) {
    this.invalidate("fault", "Invalid failure configuration");
    return;
  }
  const result = parsed.data
    ? scenario(g.data, first.id, parsed.data)
    : simulate(g.data, first.id, first.level);
  if (!isDeepStrictEqual(this.toObject().events, result.events))
    this.invalidate("events", "Timeline does not match graph");
  if (this.affected !== result.affected)
    this.invalidate("affected", "Incorrect affected count");
  if (this.failed !== result.failed)
    this.invalidate("failed", "Incorrect failure count");
});
export const Incident = mongoose.model("Incident", incidentSchema);
export const Design = mongoose.model(
  "Design",
  new Schema({ graph: snapshot, created }, options),
);
