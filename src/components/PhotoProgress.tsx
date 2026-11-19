// Progress card shown while a photo is being made. The image service gives no live progress,
// so the bar follows how long each attempt usually takes (measured against the live API) and
// eases toward 95% (99% across retries); it never goes backwards and jumps to 100% when the
// photo arrives.
import { useEffect, useState } from "react";

import { character } from "@/lib/character";
import { progressAt, type ProgressState } from "@/lib/progress";

export function PhotoProgress({ state, label: custom }: { state: ProgressState; label?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (state.done) return;
    const id = setInterval(() => tick((n) => n + 1), 120);
    return () => clearInterval(id);
  }, [state.done]);

  const pct = Math.floor(progressAt(state));
  const label = custom
    ? state.done
      ? "Done"
      : custom
    : state.done
      ? "Here it comes"
      : state.attempt > 1
        ? "Trying another shot…"
        : `${character.name} is taking a photo…`;

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className="relative flex h-72 w-52 flex-col justify-end overflow-hidden rounded-[20px] rounded-bl-md border border-white/[0.08] bg-white/[0.06] p-3.5 backdrop-blur-2xl"
    >
      <div aria-hidden className="absolute inset-0 animate-pulse bg-white/[0.04]" />
      <div className="relative flex items-end justify-between gap-2">
        <span className="text-xs leading-snug text-white/70">{label}</span>
        <span className="text-2xl font-extrabold tabular-nums tracking-tight text-white">
          {pct}%
        </span>
      </div>
      <div className="relative mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-white transition-[width] duration-150 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
