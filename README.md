# Cascade
Explore how a service failure affects an application. Work in progress.

- client/ handles local file inspection, graph editing and playback. Only send reviewed graph data to the API.
- shared/graph.ts validates the JSON import format. Edges point from consumer to dependency.
- server/ owns deterministic propagation and MongoDB incident snapshots.

Required failures propagate failure. Optional failures propagate degradation. Degradation spreads as degradation. Severity only increases during a run. Replay starts from a healthy snapshot.
