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
    <footer className="overflow-auto bg-panel border-t border-divider px-5 py-3 [&>div:first-child]:sticky [&>div:first-child]:-top-3 [&>div:first-child]:bg-panel [&>div:first-child]:pb-2">
      <div className="flex items-center gap-2.5">
        <b>Event timeline</b>
        {unsaved && (
          <span role="status" className="text-amber-300">
            Unsaved · history unavailable
          </span>
        )}
        <span className="flex-1" />
        <button
          disabled={!active}
          onClick={() => {
            if (time === end) seek(0);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <input
          aria-label="Replay time"
          type="range"
          min="0"
          max={end}
          value={time}
          disabled={!end}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        T+{time}s
      </div>
      {!active && (
        <p>Ready to simulate. Select a service and inject a failure.</p>
      )}
      {[...seen].reverse().map((e, i) => (
        <div
          className={
            "font-mono text-[13px] leading-loose text-[color:var(--tone)] s" +
            e.level
          }
          key={i}
        >
          T+{e.time}s　 <b>{name(e.id)}</b> · {status[e.level]}{" "}
          {e.cause ? "via " + name(e.cause) : "· injected"}
        </div>
      ))}
    </footer>
  );
}
