// Progress card shown while a photo is being made. The image service gives no live progress,
// so the bar follows how long each attempt usually takes (measured against the live API) and
// eases toward 95% (99% across retries); it never goes backwards and jumps to 100% when the
// photo arrives.
import { useEffect, useState } from "react";

import { character } from "@/lib/character";

export type ProgressState = {
  attempt: number;
  expectMs: number;
  startedAt: number;
  /** Percent already shown when this attempt started. */
  base: number;
  done: boolean;
};

export function newProgress(): ProgressState {
  return { attempt: 1, expectMs: 16000, startedAt: Date.now(), base: 0, done: false };
}

export function progressAt(p: ProgressState, now: number = Date.now()): number {
  if (p.done) return 100;
  const t = Math.max(0, now - p.startedAt) / p.expectMs;
  // The first attempt eases toward 95%; retries continue from there toward 99%.
  const ceiling = p.attempt > 1 ? 99 : 95;
  return p.base + (ceiling - p.base) * (1 - Math.exp(-2.5 * t));
}

/** State for a new attempt, continuing from wherever the bar is now. */
export function nextAttempt(
  p: ProgressState | null,
  attempt: number,
  expectMs: number,
): ProgressState {
  const base = p ? progressAt(p) : 0;
  return { attempt, expectMs, startedAt: Date.now(), base, done: false };
}

export function PhotoProgress({ state }: { state: ProgressState }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (state.done) return;
    const id = setInterval(() => tick((n) => n + 1), 120);
    return () => clearInterval(id);
  }, [state.done]);

  const pct = Math.floor(progressAt(state));
  const label = state.done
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
