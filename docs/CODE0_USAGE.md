# Code0 development activities

## 1. Architecture and code review

**Context.** CodeZero in VS Code, Codex provider, repository shriramlonikar/Cascade at 2921cb1. The extension reviewed the indexed repository and local checkout in read-only mode.

**Prompt submitted**

> Analyze the Cascade repository thoroughly. Explain its architecture, technology stack, frontend-to-backend communication, MongoDB persistence and failure propagation algorithm. Identify potential architectural weaknesses, maintainability issues and missing edge cases. Prioritize your recommendations by importance. Do not modify any files yet.

**Code0 response excerpt**

> Its biggest weaknesses are the coupling between simulation and persistence, inconsistent event ordering in certain graphs, limited database validation and excessive frontend responsibilities within a single component.

**Independent checks and decisions**

Code0 identified the review areas. Follow-up reproduction, implementation and testing were performed separately using Codex.

| Finding | Independent verification | Change and outcome |
| --- | --- | --- |
| Storage dependency | The engine was already pure. Startup awaited MongoDB and the run endpoint returned only after an insert. | Start HTTP independently and retry the initial connection. A successful save returns 201. A disconnected database or failed write returns 200 with persisted set to false and a visible unsaved warning. The user can replay the current result but must rerun to save it. |
| Ordering | Reversing a diamond graph with optional and required paths changed five events into four. One consumer degraded and failed in the same tick. The final severity was unchanged. | Merge simultaneous signals by highest severity. Resolve equal causes by service ID and emit each tick in ID order. Later escalation still works, including cycles. |
| Validation | Express checked graph input but the models accepted generic objects and arrays with no consistency checks. | Validate the graph on document creation, type the event fields and verify the timeline and counts against the engine. Existing records are left unchanged. |
| Frontend responsibilities | App owned HTTP requests, graph rendering, playback timers, and the editor. | Extracted the API helper, Canvas, Timeline and usePlayback hook. App still coordinates selection, editing and dialogs. |

**Verification.** Run npm test for the engine, discovery, model and API checks. The API tests use a disconnected database and a mocked write failure. Run npm run build for TypeScript and production assets. With the application and MongoDB running, node smoke.mjs checks a real saved incident and compares the returned timeline with its history record before replay.

**Results.** All 12 tests passed. The production build passed. Chrome confirmed the newly saved incident ID and timeline matched history, then verified replay, recovery and risk analysis.

## 2. Package-aware architecture discovery

**Task.** Improve the JS/TS folder importer for multiple services. Distinguish dependencies listed in manifests from references in source, explain inferred links and keep project files in the browser.

**Code0 contribution.** In the VS Code task “Package-aware discovery for Cascade”, Code0 identified that one global map merged independent Express services. It recommended indexing package boundaries before scanning files, using the existing TypeScript parser on demand, and testing nested manifests, reversed input and false positives.

> The implementation plan is ready for approval in the CodeZero panel.

Code0 stopped at planning. Its response reported no file edits, and Git showed a clean working tree at cc387e9. Codex implemented the plan separately, updated the outdated review panel wording and added a Chrome check. No new runtime dependency was required.

**Independent checks and outcome**

- The previous scanner keyed components by technology, treated manifest entries as active and matched import-like text inside comments. The new scanner uses the nearest manifest and syntax nodes. Declared-only dependencies appear as review evidence when a graph is available.
- Two Express packages with the same manifest name kept separate database connections even when input order was reversed. No cross-package links were invented. The user reviews required and optional assumptions before analysis.
- Nine discovery tests passed, including type-only imports, misleading strings, ignored trees, invalid manifests, source privacy and the 50-node limit. All 19 tests and the production build passed.
- In Chrome, node smoke-import.mjs imported two temporary services as four nodes with two edges. No non-GET requests occurred before confirmation. The analysis body excluded the source marker, unused Stripe declaration and evidence filename. The original simulation, persistence, replay and risk smoke test also passed.

**Limits.** Fixtures were synthetic. A source reference does not prove runtime use. Computed imports, multiple deployments per package and shared database identity require manual review. The lazy parser adds about 1 MB compressed on first folder import.
