import React, { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
export type Event = { id: string; time: number; level: number; cause: string };
export const status = ["Healthy", "Degraded", "Failed"];
export function usePlayback() {
  const [events, log] = useState<Event[]>([]),
    [time, seek] = useState(0),
    [playing, play] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const end = events.at(-1)?.time ?? 0,
    active = events.length > 0;
  useEffect(() => {
    if (!playing) return;
    if (time >= end) {
      play(false);
      return;
    }
    const t = setTimeout(() => seek(time + 1), 950);
    return () => clearTimeout(t);
  }, [playing, time, end]);
  const seen = events.filter((e) => e.time <= time);
  const states = new Map(seen.map((e) => [e.id, e.level]));
  function start(history: Event[], persisted = true) {
    log(history);
    seek(0);
    play(history.length > 0);
    setUnsaved(!persisted);
  }
  return {
    time,
    seek,
    playing,
    play,
    end,
    active,
    seen,
    states,
    start,
    unsaved,
    restore: () => start([]),
  };
}
export function Timeline({
  playback,
  name,
}: {
  playback: ReturnType<typeof usePlayback>;
  name: (id: string) => string | undefined;
}) {
  const { time, seek, playing, play, end, active, seen, unsaved } = playback;
  return (
    <footer>
      <div className="transport">
        <b>Event timeline</b>
        <button
          title={playing ? "Pause" : "Play"}
          disabled={!active}
          onClick={() => {
            if (time === end) seek(0);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <code>00:{String(time).padStart(2, "0")}</code>
        <input
          aria-label="Replay time"
          type="range"
          min="0"
          max={end || 1}
          value={time}
          disabled={!end}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <code>00:{String(end).padStart(2, "0")}</code>
      </div>
      {unsaved && (
        <div role="status" className="text-amber-700">
          Unsaved · history unavailable
        </div>
      )}
      {!active ? (
        <div className="empty">
          <span>Ready</span>Select a service and inject a failure to start the
          simulation.
        </div>
      ) : (
        [...seen].reverse().map((e) => (
          <div
            className={"event s" + e.level}
            key={e.id + ":" + e.time + ":" + e.level}
          >
            <code>T+{e.time}s</code>
            <i />
            <b>{name(e.id)}</b> {status[e.level]}{" "}
            {e.cause ? "via " + name(e.cause) : "· injected"}
          </div>
        ))
      )}
    </footer>
  );
}
