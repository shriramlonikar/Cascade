# Cascade

**Map service dependencies, simulate overlapping outages and trace what reaches your users.**

A customer sees a checkout error. The payments service is healthy. Where did the failure start? In Cascade’s commerce example, a database outage reaches the storefront through inventory, orders and the API gateway. You can rewind to the first symptom, change a dependency and run the same experiment again.

Cascade is a local MERN application. It simulates faults in a model and never interrupts real services.

![Cascade showing the MongoDB outage at four seconds, with five affected services and three healthy ones](docs/screenshots/outage.png)

[Run locally](#run-locally) · [Try the demo](#try-the-demo) · [Multi-failure scenarios](#run-multiple-failures-together) · [Advisor and Detective Mode](#cascade-advisor-and-detective-mode) · [Technical notes and tests](docs/ENGINEERING.md) · [Code0 activity log](docs/CODE0_USAGE.md)

## Run locally

Use Node.js 22.13 or later, npm, Git and a local MongoDB server. The project was tested with Node.js 22.13, npm 10.9 and MongoDB 8. Chrome is recommended for folder imports and required for the browser tests.

```sh
git clone https://github.com/shriramlonikar/Cascade.git
cd Cascade
npm ci
```

**Terminal 1** — start a dedicated MongoDB instance from the repository root. Skip this step if you already have a running MongoDB server.

```powershell
# Windows PowerShell
New-Item -ItemType Directory -Force .data/local
mongod --dbpath .data/local --bind_ip 127.0.0.1 --port 27019
```

On macOS or Linux, use `mkdir -p .data/local` in place of `New-Item` and run the same `mongod` command.

**Terminal 2** — from the repository root, start the API and React development server together.

```sh
npm run dev
```

Open [Cascade](http://127.0.0.1:5173/) and check [database health](http://127.0.0.1:5173/api/health). A connected database returns `{"connected":true}`.

The default URI is `mongodb://127.0.0.1:27019/cascade`. For an existing instance on port 27017, set `MONGODB_URI` in Terminal 2 **before** starting the app. Use `$env:MONGODB_URI = "mongodb://127.0.0.1:27017/cascade"` in PowerShell or `export MONGODB_URI="mongodb://127.0.0.1:27017/cascade"` in a POSIX shell. The server reads the process environment directly.

If MongoDB is offline, you can still edit, export, simulate and analyze. Saving and history require a connection. Unsaved incidents must be rerun after reconnection.

## Try the demo

1. Open **Commerce platform**, select **MongoDB** and leave **Service crash** selected. Keep auto-recovery off.
2. Click **Inject failure**. At T+2s, Order Service has failed. At T+4s, Storefront fails. Five of eight services are affected, shown as **63%** after rounding.
3. Scrub the timeline back to T+1s. Only MongoDB and Inventory should be affected. Choose **Restore all** to return to editing.
4. Crash **Redis** instead. The dashed connection is optional, so Auth Service degrades and continues operating. Compare the two incidents in **History**.
5. Choose **Analyze all** to rank every possible single-service crash by failed count, then total affected.

![Healthy commerce graph with the service inspector, failure controls and timeline](docs/screenshots/workspace.png)

## Model your own system

- **Edit the graph.** Select **Add service**, then drag from the consumer’s right port to the dependency’s left port. On narrow screens, drag from bottom to top. Select the consumer to change **Required** to **Optional** or click **×** to disconnect.
- **Import a project.** Choose **Import → Local project folder** and select the common root of your frontend and backend. The browser inspects JavaScript, TypeScript and Python FastAPI source. Review inferred services and links before confirming. The importer neither executes project code nor uploads source files. Graph labels and topology are sent to the local API for analysis, simulation and saving.
- **Exchange diagrams.** Load the [sample JSON](docs/example.json) using **Import → Cascade JSON**. Export downloads a portable graph. **Save** creates a design snapshot. **Saved** opens designs, while **History** replays incidents using the graph stored at the time of the run.

### Six failure scenarios

Select **Order Service** to see all six options. The inspector filters choices by service type and available connections.

| Scenario | What happens in the model |
| --- | --- |
| Service crash | The selected service fails immediately. |
| High latency | The service degrades. A response at or above its deadline fails when the deadline expires, rounded up to a whole second. |
| Request timeout | The service degrades while waiting and fails after the chosen delay. |
| Network partition | Click a link to preselect it, or choose a connection explicitly in the inspector. Its consumer fails on a required link or degrades on an optional one. |
| CPU overload | The service degrades. At 95% peak load or higher, it fails after three seconds. |
| Rate limiting | Partial rejection degrades the service. Rejecting all requests causes failure. |

**Auto-recover** clears that fault’s effects after the chosen duration. Services still affected by another fault stay degraded or failed. Recovery takes precedence over pending failures, including those due at that same second.

### Run multiple failures together

1. Select a service, choose its fault and optionally enable **Auto-recover**. Duration is measured from that fault’s start.
2. Leave **Scenario start (s)** at zero for simultaneous injection or enter a delay of up to 120 seconds. Click **Add to scenario**.
3. Repeat on up to eight distinct services. Adding the same consumer again replaces its entry, including for a partition. Remove an entry with the × beside it.
4. Choose **Run scenario**. Scrub the timeline to inspect the active causes. Separate failures can clear at different times. **Inject failure** still runs just the current form immediately.
5. Open **View advice** for recovery priorities. With MongoDB connected, open **History** to replay the entire schedule. Loading a different graph clears the draft queue.

Try a permanent high latency fault on the API Gateway and a five-second crash on MongoDB. At T+4s, both faults affect the gateway. At T+5s, the database recovers and the gateway drops from failed to degraded.

![Two simultaneous failures on the commerce graph at T+4s](docs/screenshots/scenario.png)

## Cascade Advisor and Detective Mode

Both tools use the architecture on the canvas. Open a saved graph, import JSON or choose a project folder. For a folder, check the inferred connections and click **Confirm architecture** first. Missing links can hide downstream impact. A single isolated service still works as a one-service case.

**Advisor** previews a crash at the selected service. During a simulation or replay, choose **View advice** to see the incident origin, one impact path, the total number of services affected across the run, immediate checks and prevention ideas. The timeline shows the current tick, so its counts can differ after recovery. Advice comes from rules for each fault and service type. It never edits your project or contacts an AI provider.

For a scheduled run, Advisor estimates which fault would have prevented the most disruption. It reruns the schedule without each fault and compares the time services spent degraded or failed. See the [scoring method](docs/ENGINEERING.md#scheduled-incidents).

**Investigate** opens a 15-minute Detective Mode case. Cases stay in server memory and do not appear in History. Start a case, select nodes to inspect simulated logs, then submit the suspected service and fault once. For a network partition, identify the consumer that lost connectivity. The service earns 60 points and the fault earns 40. Each of up to three hints costs 10 points. After submission, review the answer and Advisor report or start another case. **Canvas** returns to the original graph.

Choose **Advanced · Two failures** on any graph with at least two nodes to diagnose two simultaneous faults. Enter them in either order. Each service earns 30 points and each correctly paired fault earns 20.

![Detective Mode with a simulated incident and service logs](docs/screenshots/detective.png)

## Architecture and technologies

```mermaid
flowchart LR
  F[Local project files] -->|Browser only| UI[React and React Flow]
  UI -->|Graph and failure settings| API[Express on Node.js]
  API --> SIM[Simulation engine]
  SIM -->|Ordered events| API
  API --> Cases[In-memory investigations]
  UI --> Advisor[Rule-based Advisor]
  API -->|Timeline and impact| UI
  API <-->|Mongoose| DB[(MongoDB)]
```

| Layer | Responsibilities |
| --- | --- |
| [Client](client/) | React 19, React Flow, Tailwind CSS 4 and Vite 6 power editing, discovery, playback and visualization. |
| [Shared contracts](shared/) | TypeScript and Zod define graph structure and failure settings. The API and replay validator share the same simulation engine. |
| [Server](server/) | Express 5 on Node.js validates requests, computes timelines, ranks crash scenarios and grades investigations. |
| [Persistence](server/models.ts) | Mongoose 8 stores designs and incident snapshots in MongoDB. |
| [Tests](docs/ENGINEERING.md#verification) | Vitest exercises discovery, the engine, models and HTTP endpoints. Playwright Core drives Chrome against the running application. |

## Tests and production build

```sh
npm test
npm run build
```

To serve the compiled client, stop the development server and run `npm start` from the same terminal. Both modes use port 5173. The [verification guide](docs/ENGINEERING.md#verification) includes browser commands, expected results and troubleshooting.

## Development with Code0

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) with the Codex provider for three development activities. The [activity log](docs/CODE0_USAGE.md) includes screenshots, independent checks and outcomes.

| Activity | Code0 contribution | What I verified and the outcome |
| --- | --- | --- |
| 1. Architecture review | Flagged persistence coupling and inconsistent event ordering. | Reversed the edges of a diamond graph and tested failed database writes. Simultaneous signals now resolve consistently, and an unsaved run can still play. |
| 2. Project discovery | Proposed grouping source files by package and distinguishing declarations from imports. | Tested two Express apps with separate dependencies. The importer now preserves both services and ignores declaration-only integrations. |
| 3. Simulation and replay review | Flagged invalid historical events and stale partition selection. | Reproduced and fixed both cases. Chrome now verifies that a malformed record is skipped and service navigation clears the selected link. |

## Known limitations

- This is a single-user localhost app without authentication. Keep it bound to loopback. Use a separate database for testing.
- Each fault travels independently at one second per dependency hop. Overlaps use the highest active severity. A partition affects its own propagation wave only. The thresholds are assumptions. The inspector shows current impact, while stored totals count services affected at any point.
- Static discovery can miss dynamic imports, custom wrappers and shared databases. Graphs are limited to 50 services and 200 connections. See [discovery limits](docs/ENGINEERING.md#discovery).
- History checks saved incidents against the current simulation rules before replay. It skips incompatible records and shows a warning without changing MongoDB. Older records have no engine version, so a future rule change may require a migration.

[See the Code0 replay and partition regression checks](docs/CODE0_USAGE.md#3-simulation-and-replay-review).
