# Cascade engineering guide

[README](../README.md) · [Code0 evidence](CODE0_USAGE.md)

## How a failure travels

The arrow `orders → inventory` means Orders uses Inventory. To find who is affected when Inventory fails, [the engine](../shared/engine.ts) builds a reverse adjacency list. It starts at the injected service and processes all effects at the same simulated second together.

1. A failed required dependency fails its consumer. An optional dependency can degrade its consumer. Degradation spreads as degradation.
2. The strongest simultaneous signal wins. For equally severe signals, the engine keeps the lexicographically smallest immediate cause. This gives a stable replay but omits alternative simultaneous causes.
3. A node is scheduled again only if its severity increases. With healthy, degraded and failed states, each node can escalate at most twice. This bounds traversal even when the graph contains cycles.
4. Timed scenarios combine initial and delayed waves. If recovery is enabled, events at or after the cutoff are discarded and each affected node gets a recovery event. Rewinding reconstructs state from the stored event prefix.

A partition removes one edge from the simulated topology and seeds the consumer. Other edges remain active. In a cycle, the dependency may still be affected indirectly through another path.

### Worked example

| Simulated time | New failure | Affected so far |
| --- | --- | --- |
| 0s | MongoDB | 1 |
| 1s | Inventory | 2 |
| 2s | Order Service | 3 |
| 3s | API Gateway | 4 |
| 4s | Storefront | 5 |

The initial database counts toward impact. The inspector rounds 5 ÷ 8 to 63%. A recovery event returns the current count to zero. The incident summary retains the five services affected during the run.

## Scheduled incidents

POST `/api/run` also accepts `{graph, plan: [{root, start, fault}, …]}`. Use one to eight unique service IDs. Each start is an integer from 0 to 120 seconds. A duration of zero keeps the fault active until manual reset. Each partition uses its consumer as the root.

[The scheduler](../shared/multi.ts) offsets the individual waves and groups all changes for a service at one tick before updating its state. Each event includes the remaining root IDs, immediate causes, severities and partition markers. The highest live severity wins. A recovery clears only its own contribution. Totals count distinct services across the full run. The engine models independent waves, so a cut in one wave does not reroute another or model traffic shifts. MongoDB and the browser validate scheduled snapshots against the ordered events and all contributions.

Advisor reruns the schedule once per omitted fault. It compares total impact from tick zero through the last event inclusive, charging two points per failed service per second and one per degraded service. Larger reductions rank first. This estimates the benefit of preventing a fault over the modeled window. It does not estimate actual repair time or probability.

## HTTP and storage

[Express routes](../server/app.ts) accept JSON bodies up to 128 KB. The server uses [graph validation](../shared/graph.ts) and [failure validation](../shared/fault.ts). Graphs must have unique node IDs, distinct directed edges and existing endpoints. Self-links are rejected. Cycles are allowed.

| Method and route | Input and result |
| --- | --- |
| GET `/api/health` | Returns a Boolean `connected` flag for MongoDB. |
| POST `/api/designs` | A graph creates a new design snapshot. Returns 201. |
| GET `/api/designs` | Returns up to 30 designs, newest first. |
| POST `/api/risk` | A graph returns the impact of crashing each node. No incident is saved. |
| POST `/api/run` | Accepts a graph with a root and fault or a [schedule](#scheduled-incidents). Returns ordered events, counts and persistence status. |
| POST `/api/cases` | Creates a case on a graph. Append `?mode=advanced` for two faults. |
| POST `/api/cases/:id/hint` | Returns the hints unlocked so far, up to three. |
| POST `/api/cases/:id/submit` | Grades one diagnosis and closes the case. Closed or expired cases return 410. |
| GET `/api/history` | Returns up to 30 incident snapshots, newest first. |

### Reproducible API check

With the app running, execute this PowerShell example from the repository root. It creates one incident when MongoDB is connected.

```powershell
$graph = Get-Content -Raw docs/example.json | ConvertFrom-Json
$request = @{
    graph = $graph
    root  = "db"
    fault = @{ kind = "crash"; duration = 0 }
} | ConvertTo-Json -Depth 10
$run = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5173/api/run -ContentType application/json -Body $request
$run | Select-Object affected, failed, persisted
$run.events | Format-Table time, id, level, cause
```

Expect two failures. The first event is `db` at zero seconds. The second is `app` at one second, caused by `db`. A duration of zero disables automatic recovery.

A successful insert returns HTTP 201 with `persisted: true`. When storage is unavailable a valid run can return HTTP 200 with `persisted: false`. The UI marks it unsaved. History and design routes return 503 while disconnected. Invalid graphs, missing roots and invalid fault settings return 400. The legacy `level` input remains supported for older clients.

## Replay and partition safeguards

The [history reader](../shared/replay.ts) checks each record independently in the browser. It validates graph endpoints and fields before computing the expected events. It compares timestamps, service IDs, severity, causes, messages and cumulative counts. Independent events within a single tick can appear in a different order. Compatible legacy incidents without failure settings use the initial severity. Playback uses the original stored events.

An invalid record is skipped with a count in the dialog. Other valid records remain available. The reader never rewrites MongoDB. There is no engine version on older incidents, so valid records from incompatible rule sets may also be skipped.

Selecting a different service, including through **Used by**, clears the previous partition target. Choosing **Network partition** manually requires an explicit connection before injection. Clicking an edge sets the precise consumer and dependency, even if the same edge is clicked again after changing the dropdown.

## Discovery

[Folder discovery](../client/discovery.ts) groups files by the nearest package manifest. The TypeScript parser is loaded on demand for JS and TS files. It checks imports and literal module calls. Comments, type-only imports and dependency declarations alone do not create service nodes.

[Python discovery](../client/python.ts) uses source patterns for FastAPI creation, routers and common database clients. A matching Next.js proxy path and a unique FastAPI router prefix can suggest a cross-package link. Multiple matches require manual review. The scanner can miss computed routes, merge multiple processes in one package, or infer a connection from code that never runs.

Files larger than 300,000 bytes are skipped. The total scan limit is 12,000,000 bytes. Hidden paths, virtual environments, dependencies and common build directories are skipped. Review service names and links before confirming. Exported JSON and saved snapshots contain the graph, so remove sensitive labels before sharing.

## Investigation lifecycle

Use `?mode=advanced` on case creation for two simultaneous faults. Submit `service`, `kind`, `service2` and `kind2` with distinct services. The answer includes the plan only after submission.

- POST `/api/cases` accepts the validated canvas graph. The server samples a dependency target, or any service if there are no links, then chooses a supported scenario. Only a case ID, expiry, symptom and synthetic observations go back to the browser.
- POST `/api/cases/:id/hint` returns cumulative hints. POST `/api/cases/:id/submit` takes `{service, kind}`, grades one valid submission and deletes the case. Invalid service IDs leave the case open.
- Cases expire after 15 minutes. The local Express process keeps up to 100 in memory and evicts the oldest when full. Restarting the server clears them. These exercises stay out of incident history.
- [Advisor](../shared/advisor.ts) uses the simulation engine and follows recorded causes back from the last non-recovery event. It presents one path when several branches are affected. Older records without a fault configuration use a clearly labeled illustrative scenario matching their initial severity.

## Verification

From the repository root, run `npm test` and `npm run build`. The build runs the TypeScript checker and bundles the client. The automated suite uses local fixtures, ephemeral HTTP listeners and model validation. It does not require a live MongoDB instance.

| Suite | Tests | Coverage |
| --- | ---: | --- |
| [Engine](../server/engine.test.ts) | 14 | Cycles, simultaneous signals, failure thresholds, partitions and recovery |
| [Discovery](../client/discovery.test.ts) | 14 | Package ownership, ignored files, evidence, FastAPI and proxy matching |
| [API and models](../server/app.test.ts) | 13 | Scheduled incidents, replay validation, advanced investigation, case expiry, grading, Advisor, request errors, offline operation, rejected writes and invalid snapshots |

The [replay suite](../shared/replay.test.ts) adds five tests for a total of 46. It covers mixed valid and invalid records, dangling edges, malformed events, recovery and ordering within a tick.

The simulated write failure intentionally logs `Incident write failed Error` during the test. Check the Vitest pass count.

For end-to-end checks, install Google Chrome, start the application with a dedicated MongoDB database and confirm `connected` is true. Run these commands sequentially in another terminal. The incident tests write sample records and expect the newest record to be their own.

```sh
node smoke.mjs
node smoke-import.mjs
node smoke-investigate.mjs
node smoke-multi.mjs
node smoke-faults.mjs
node smoke-review.mjs
```

- [Core workflow](../smoke.mjs) checks that MongoDB returns the saved incident ID and events, replays the incident and checks graph visibility during dragging.
- [Scheduled incidents](../smoke-multi.mjs) checks queue layout at 390, 1000, 1440 and 1536 pixels, then verifies independent recovery, history replay, Advisor and a two-fault investigation on an imported graph.
- [Investigation](../smoke-investigate.mjs) checks JSON import, advice, hints, scoring and return to the original canvas.
- [Folder import](../smoke-import.mjs) generates two temporary services, verifies that no data is posted before confirmation and inspects the analysis request.
- [Fault scenarios](../smoke-faults.mjs) exercises all six scenarios, edge selection, recovery, rewind and replay.

- [Review regressions](../smoke-review.mjs) checks service navigation, explicit link selection, reselecting a canvas edge, and a mocked history response containing one invalid and one valid legacy record. The mock is limited to this browser session.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Empty history or unsaved warning | Check the health endpoint and the MongoDB port. If the connection string changes, restart the server with the new environment. |
| Port 5173 already in use | Stop the other Cascade server. Development and production use the same port. |
| Blank page after starting production | Run `npm run build` from the repository root before `npm start`. |
| Folder import misses an application | Select the parent folder, check for supported entry points, then add any missing nodes or dependencies manually. |
| Changes to a design do not appear in replay | History keeps an independent graph snapshot. Simulate the edited design to create a new incident. |
