// Progress bar math for the photo card. The image service gives no live progress, so the bar
// follows how long each attempt usually takes (measured against the live API) and eases toward
// 95% (99% across retries); it never goes backwards and jumps to 100% when the photo arrives.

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
