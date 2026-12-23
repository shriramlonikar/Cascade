# Code0 development activities

[Back to Cascade](../README.md) · [Engineering guide](ENGINEERING.md)

I used the [Code0 extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) in VS Code with Codex as the provider. The three activities below separate Code0’s recommendations from implementation and verification done outside the extension with Codex assistance. The screenshots show the extension sessions. The linked source and tests show the resulting work.

## 1. Architecture and code review

**Reviewed revision** [2921cb1](https://github.com/shriramlonikar/Cascade/commit/2921cb1) · **Implementation** [cc387e9](https://github.com/shriramlonikar/Cascade/commit/cc387e9)

I asked Code0 to trace a simulation from the React interface through Express and MongoDB, inspect the propagation algorithm, and prioritize weaknesses without editing files.

**What Code0 found.** The engine was separate from HTTP and storage, but the API still depended on a successful database write. Code0 also identified event ordering, weak database validation and excessive responsibilities in the React entry point.

| Independent check | Decision and result |
| --- | --- |
| Reversing a diamond graph’s edge order changed five timeline events into four. The same consumer could degrade and fail at the same second. | Resolve each tick together and keep the strongest signal. A later escalation remains possible. The [regression test](../server/engine.test.ts) compares both input orders. |
| Startup waited for MongoDB. A failed insert prevented the client from receiving a computed timeline. | Start the server independently, retry connection and return a visible unsaved result when storage fails. [API tests](../server/app.test.ts) cover disconnection and failed writes. |
| Model fields allowed inconsistent timelines and counts. | Validate snapshots against the graph and computed result when creating documents. Verify saved IDs and events in Chrome. |
| One component handled API calls, graph rendering and timers. | Extracted [Canvas](../client/Canvas.tsx), [Timeline and playback](../client/Timeline.tsx) and the [API helper](../client/api.ts). |

All 12 tests at that stage passed. The browser check also verified persistence, replay, recovery and risk analysis.

<details>
<summary>Screenshot of the architecture review request and repository inspection</summary>

![Code0 checking the indexed Cascade repository against the original local checkout](screenshots/code0-review.png)

</details>

## 2. Package-aware architecture discovery

**Reviewed revision** [cc387e9](https://github.com/shriramlonikar/Cascade/commit/cc387e9) · **Implementation** [5861b90](https://github.com/shriramlonikar/Cascade/commit/5861b90)

The importer merged separate Express services and could turn unused dependencies into nodes. I asked Code0 to design package-aware discovery, preserve the evidence for each link and keep analysis inside the browser.

**What Code0 proposed.** Assign each source file to its nearest `package.json`, parse runtime imports using TypeScript and keep declaration-only evidence separate. Code0 produced a plan. The implementation recorded in this revision was completed separately from the extension.

**Independent check.** I tested two Express applications sharing a package name, each using a different database. Reversing file order produced the same graph. Fixtures included comments, string literals, type-only imports, test files and ignored directories. The [Chrome check](../smoke-import.mjs) observed no POST before confirmation and checked that the graph request excluded source markers and evidence filenames.

**Outcome.** The browser fixture produced four nodes and two correct links. All 19 tests at that stage passed. The later [FastAPI extension](../client/python.ts) is separate work.

<details>
<summary>Screenshot of the discovery requirements and Code0 planning session</summary>

![Code0 inspecting the package discovery problem and proposing grouping by nearest package manifest](screenshots/code0-discovery.png)

</details>

## 3. Simulation and replay review

**Reviewed revision** `d1bf7f2` · **Mode** Read-only review

I asked Code0 to check all six scenarios for propagation errors, threshold boundaries, early recovery, partition isolation, blast-radius counts and compatibility with old timelines. I requested reproducible cases and severity rankings.

**What Code0 found.** The extension reported 19 passing engine and API tests and no critical defect in core propagation. It identified two high-priority risks outside the engine. I checked both in Chrome against the reviewed build.

| Case | Independent reproduction | Observed result and outcome |
| --- | --- | --- |
| Invalid historical events | In a browser-only mock of `GET /api/history`, replace the events with a failed service ID absent from the eight-node snapshot. Open the record. The fixture never enters MongoDB. | The inspector reported **1 of 8** affected while zero nodes were marked failed. **Open.** Validate events against the stored graph before replay and reject inconsistent records. |
| Stale partition selection | Click **Order Service → Inventory**, then navigate to **API Gateway** through **Used by**. Inspect the selected fault and connection before injecting. | Partition mode stayed active and changed from `orders:stock` to `web:api`. **Open.** Clear the previous link on navigation and require explicit selection if it no longer applies. Until then, reselect the intended edge and verify both endpoints. |

**Other decisions.** Equal-strength signals retain one representative cause. A partition removes one link, so cycles can still affect either endpoint through another route. Recovery cancels escalation at the same tick. Current and cumulative impact measure different things. These rules are now explicit in the [engineering guide](ENGINEERING.md). Historical records have no engine version. Playback advances on a 950 ms timer, so simulated seconds should not be used as a wall-clock benchmark.

**Verification result.** The full suite passed 33 tests, including 14 engine tests, five API/model tests and 14 discovery tests. The production build passed. A fresh Chrome run of the MongoDB crash persisted five affected services out of eight. The two browser reproductions above are outside the passing automated suite and remain open.

![Code0 executive summary showing the two high-priority findings and additional modeling and testing risks](screenshots/code0-simulation.png)
