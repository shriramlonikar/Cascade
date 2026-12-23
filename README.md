# Cascade
Explore how a service failure affects an application. Work in progress.

- client/ handles local file inspection, graph editing and playback. Only send reviewed graph data to the API.
- shared/graph.ts validates the JSON import format. Edges point from consumer to dependency.
- server/ owns deterministic propagation and MongoDB incident snapshots.

Required failures propagate failure. Optional failures propagate degradation. Degradation spreads as degradation. Severity only increases during a run. Replay starts from a healthy snapshot.

## Run locally
Use Node 22.13+, npm and MongoDB 8. From the repository root run `npm ci`. In PowerShell start MongoDB in a separate terminal:

    New-Item -ItemType Directory -Force .data/local
    mongod --dbpath .data/local --bind_ip 127.0.0.1 --port 27020

In another terminal:

    $env:MONGODB_URI = "mongodb://127.0.0.1:27020/cascade"
    npm run dev

Open http://127.0.0.1:5173. Without MONGODB_URI the default port is 27019. For production assets use npm run build then npm start with the same environment. This is a local single-user app without authentication. Do not expose it publicly.

## Try Cascade
Select MongoDB in Commerce platform, then Inject failure. Five of eight nodes are affected. Scrub the simulated seconds, restore all and open History to replay. Analyze all ranks individual crashes by failed count then affected count. Each edge takes one simulated second. Restoration resets the view. Save creates a new snapshot. History and Saved show the latest 30 records each.

Use Import for the template, [example JSON](docs/example.json) or a local JS/TS folder. Inspect inferred services and adjust links before confirming. Drag from the bottom of a consumer to the top of its dependency. Click a dependency's Required/Optional button to toggle it. Export with the download icon.

## Python FastAPI folder import

Choose Import → Local project folder and select the parent of the frontend and backend directories, or select a standalone Python service. The scanner looks for FastAPI app creation in Python source and groups files by the nearest pyproject.toml, requirements.txt or package.json. It recognizes common SQLAlchemy PostgreSQL and SQLite configurations, direct PostgreSQL connections, MongoDB clients and Redis clients. It skips hidden paths including .env and .venv. It never starts Python or connects to the discovered services.

Matching Next.js proxy paths and FastAPI router prefixes can suggest a link when exactly one backend matches. Review these assumptions before simulation. Dynamic configuration, custom wrappers and multiple apps sharing one package may need manual correction. Only graph data is sent for analysis.

## Limits
The folder scanner loads the TypeScript parser on demand (about 1 MB compressed) to inspect JS/TS imports and literal require calls. JavaScript packages are identified by package.json. A dependency declaration alone does not create a node. Review inferred links within each package, check proxy links and connect remaining packages manually and check for shared databases. Multiple processes in one package can be merged, and import references do not prove runtime use. It skips files over 300 KB, limits scanned content to 12 MB and ignores hidden paths, vendor and common build directories. No source upload. Graph names and topology are stored locally when saved or simulated. Remove sensitive labels. Graphs support 50 nodes and 200 links. Results model the reviewed graph, with no live fault injection.

## Verification
Run npm test for unit tests. With Chrome installed and Cascade running, node smoke.mjs exercises simulation and history and creates one demo incident. Run node smoke-import.mjs to test folder import and inspect the graph request with temporary sample services. See [Code0 review log](docs/CODE0_USAGE.md).

## Code0 development experience

[Activity 1 — architecture review](docs/CODE0_USAGE.md) covers how Code0 helped identify four issues and how they were independently verified. Simulations can run while MongoDB is offline. Unsaved timelines are temporary and will not be added to history automatically.

[Activity 2 — architecture discovery](docs/CODE0_USAGE.md#2-package-aware-architecture-discovery) describes Code0’s design guidance for separating services and filtering false positives, followed by independent implementation and browser verification.

## Failure injection

Select Order Service in Commerce platform to try all six scenarios. The inspector filters choices by service type. Click a connection to preselect its network partition. The graph and logs model a single injected fault at a time.

| Scenario | Simulated rule |
| --- | --- |
| Service crash | Immediate failure |
| High latency | Immediate degradation. A response time at or above the deadline fails at the deadline, rounded up to a whole second. |
| Request timeout | Requests stall immediately, then fail after the chosen wait. |
| Network partition | Cut one directed connection. Its consumer fails for a required link or degrades for an optional link. Other clients retain access to the dependency. |
| CPU overload | Immediate degradation. A peak of 95% or above causes failure at three seconds. Available on managed backend components. |
| Rate limiting | Degrade for partial rejection, fail for 100% rejection. Available on gateways, services and external APIs. |

Each hop takes one simulated second. These thresholds are modeling assumptions. No real requests, resource loads or network changes occur. Auto-recovery is optional. At the chosen second all affected nodes recover simultaneously and pending events are cancelled, including events due at that second. The inspector shows current impact. Stored totals count services affected or failed at any point. History replays stored events, including older runs without a fault configuration.

With Chrome and MongoDB running, run node smoke-faults.mjs to exercise six demo incidents and replay.
