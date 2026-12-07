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
      className="relative flex h-72 w-52 flex-col justify-end overflow-hidden rounded-[20px] rounded-bl-md bg-white p-3.5 shadow-[0_1px_4px_rgba(40,20,90,.05)]"
    >
      <div aria-hidden className="absolute inset-0 animate-pulse bg-[#F1EAFE]" />
      <div className="relative flex items-end justify-between gap-2">
        <span className="text-xs font-semibold leading-snug text-[#5B5670]">{label}</span>
        <span className="text-2xl font-extrabold tabular-nums tracking-tight text-[#111]">
          {pct}%
        </span>
      </div>
      <div className="relative mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#E6E3EF]">
        <div
          className="h-full rounded-full bg-[#7B2FF2] transition-[width] duration-150 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
