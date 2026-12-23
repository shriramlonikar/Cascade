import React from "react";
import { type Plan, priorities } from "../shared/multi";
import type { Graph } from "../shared/graph";
import { serviceName, advise } from "../shared/advisor";
import { labels, describe } from "../shared/fault";
import { X } from "lucide-react";
type Props = { g: Graph; plan: Plan };
export function PlanPanel({
  g,
  plan,
  remove,
  run,
  time,
}: Props & { remove?: (id: string) => void; run?: () => void; time?: number }) {
  return (
    <section id="scenario-panel" className="mt-4 border-t border-line pt-3">
      <h3>Scenario · {plan.length} / 8</h3>
      {plan.map(({ root, start, fault: f }) => (
        <div
          key={root}
          className="flex items-center gap-2 border-b border-line py-2 text-sm"
        >
          <div className="flex-1 min-w-0 wrap-anywhere">
            <b>
              {serviceName(g, root)}
              {f.kind === "partition" && " → " + serviceName(g, f.target)}
            </b>
            <div>
              {labels[f.kind]} · T+{start}s{" "}
              {f.duration ? "– " + (start + f.duration) + "s" : "· manual"}
            </div>
            <small>
              {time !== undefined
                ? time < start
                  ? "Scheduled"
                  : f.duration && time >= start + f.duration
                    ? "Recovered"
                    : "Active"
                : describe(f)}
            </small>
          </div>
          {remove && (
            <button
              title={"Remove " + serviceName(g, root)}
              onClick={() => remove(root)}
            >
              <X />
            </button>
          )}
        </div>
      ))}
      {run && (
        <>
          <p className="text-xs my-3">
            Select another service to add a failure. Adding the same service
            replaces its entry.
          </p>
          <button className="primary wide" onClick={run}>
            Run scenario
          </button>
        </>
      )}
    </section>
  );
}
export function MultiAdvice({ g, plan }: Props) {
  const { ranking, affected, failed, end } = priorities(g, plan);
  return (
    <div className="advice">
      <h2>
        {affected} of {g.nodes.length} affected · {failed} failed
      </h2>
      <h3>Recovery priority</h3>
      <p>
        Estimated impact avoided by preventing each fault separately over {end}
        s. Each failed service costs two points per second, each degraded
        service one. Ties have equal priority.
      </p>
      {ranking.map(({ root, fault, saved, start }, i) => {
        const a = advise(g, root, fault);
        return (
          <section className="mt-4 border-t border-line pt-3" key={root}>
            <b>
              {i + 1}. {serviceName(g, root)}
              {a.target && " → " + serviceName(g, a.target.id)}
            </b>
            <p className="text-sea">
              {a.title} · T+{start}s · {saved} points avoided
            </p>
            <small>{a.chain.map((id) => serviceName(g, id)).join(" → ")}</small>
            <p>{a.now}</p>
            <p>{a.later}</p>
            <p>{a.context}</p>
          </section>
        );
      })}
    </div>
  );
}
