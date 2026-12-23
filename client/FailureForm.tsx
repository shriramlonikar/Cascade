import React, { useState } from "react";
import { Zap } from "lucide-react";
import { labels, supported, type Fault } from "../shared/fault";
import type { Graph } from "../shared/graph";

type Kind = Fault["kind"];
function NumberField({
  label,
  field,
  value,
  min = 1,
  max,
}: {
  label: string;
  field: string;
  value: number;
  min?: number;
  max: number;
}) {
  return (
    <label className="parameter">
      {label}
      <input
        name={field}
        type="number"
        required
        min={min}
        max={max}
        defaultValue={value}
      />
    </label>
  );
}
export function FailureForm({
  g,
  node,
  edge,
  inject: immediate,
  queue,
}: {
  g: Graph;
  node: Graph["nodes"][number];
  edge: string;
  queue: (root: string, fault: Fault, start: number) => void;
  inject: (root: string, fault: Fault) => void;
}) {
  const links = g.edges.filter(
    (e) => e.source === node.id || e.target === node.id,
  );
  const selectedLink = links.some((l) => l.source + ":" + l.target === edge)
    ? edge
    : "";
  const [linkId, setLinkId] = useState(selectedLink);
  const [kind, choose] = useState<Kind>(selectedLink ? "partition" : "crash");
  const [automatic, toggle] = useState(false);
  const name = (id: string) => g.nodes.find((n) => n.id === id)?.name;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const inject = (root: string, f: Fault) =>
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
          "queue"
            ? queue(root, f, Number(form.get("start")))
            : immediate(root, f);
        const duration = Number(form.get("duration"));
        const num = (field: string) => Number(form.get(field));
        switch (kind) {
          case "partition": {
            const link = links.find(
              (l) => l.source + ":" + l.target === form.get("link"),
            );
            if (link)
              inject(link.source, { kind, duration, target: link.target });
            break;
          }
          case "latency":
            inject(node.id, {
              kind,
              duration,
              delay: num("delay"),
              deadline: num("deadline"),
            });
            break;
          case "timeout":
            inject(node.id, { kind, duration, wait: num("wait") });
            break;
          case "cpu":
            inject(node.id, { kind, duration, usage: num("usage") });
            break;
          case "rate":
            inject(node.id, { kind, duration, rejected: num("rejected") });
            break;
          case "crash":
            inject(node.id, { kind, duration });
        }
      }}
    >
      <label>
        Failure injection
        <select
          aria-label="Failure type"
          value={kind}
          onChange={(e) => {
            setLinkId("");
            choose(e.target.value as Kind);
          }}
        >
          {(Object.keys(labels) as Kind[])
            .filter((k) => supported(node.type, k))
            .map((k) => (
              <option
                key={k}
                value={k}
                disabled={k === "partition" && !links.length}
              >
                {labels[k]}
                {k === "partition" && !links.length ? " · connect first" : ""}
              </option>
            ))}
        </select>
      </label>
      <div key={kind}>
        {kind === "crash" && (
          <small>Immediately takes this service offline.</small>
        )}
        {kind === "latency" && (
          <>
            <NumberField
              field="delay"
              label="Response (ms)"
              value={1500}
              max={30000}
            />
            <NumberField
              field="deadline"
              label="Deadline (ms)"
              value={2000}
              max={30000}
            />
            <small>
              Degrades immediately. Fails if the response meets or exceeds the
              deadline.
            </small>
          </>
        )}
        {kind === "timeout" && (
          <>
            <NumberField field="wait" label="Timeout (s)" value={3} max={30} />
            <small>Requests stall, then fail at the deadline.</small>
          </>
        )}
        {kind === "cpu" && (
          <>
            <NumberField
              field="usage"
              label="Peak CPU (80–100%)"
              min={80}
              value={98}
              max={100}
            />
            <small>
              Degrades first. At 95% or above, fails after 3 seconds.
            </small>
          </>
        )}
        {kind === "rate" && (
          <>
            <NumberField
              field="rejected"
              label="Rejected requests (%)"
              value={30}
              max={100}
            />
            <small>
              Partial rejection degrades service. 100% causes failure.
            </small>
          </>
        )}
        {kind === "partition" && (
          <>
            <label>
              Connection
              <select
                name="link"
                required
                value={linkId}
                onChange={(e) => setLinkId(e.target.value)}
              >
                <option value="" disabled>
                  Choose a connection
                </option>
                {links.map((e) => (
                  <option
                    key={e.source + ":" + e.target}
                    value={e.source + ":" + e.target}
                  >
                    {name(e.source)} → {name(e.target)} (
                    {e.optional ? "optional" : "required"})
                  </option>
                ))}
              </select>
            </label>
            <small>
              Only this link is cut. Its consumer fails on required links or
              degrades on optional ones.
            </small>
          </>
        )}
      </div>
      <label className="my-3 flex items-center gap-2 cursor-pointer">
        <input
          className="accent-sea"
          type="checkbox"
          checked={automatic}
          onChange={(e) => toggle(e.target.checked)}
        />
        Auto-recover
      </label>
      {automatic && (
        <NumberField
          field="duration"
          label="Duration (s)"
          value={10}
          max={120}
        />
      )}
      <button
        className="primary wide"
        disabled={kind === "partition" && !linkId}
      >
        <Zap />
        Inject failure
      </button>
      <div className="mt-3 border-t border-line pt-3">
        <NumberField
          field="start"
          label="Scenario start (s)"
          min={0}
          max={120}
          value={0}
        />
        <button
          value="queue"
          className="wide"
          disabled={kind === "partition" && !linkId}
        >
          Add to scenario
        </button>
      </div>
    </form>
  );
}
