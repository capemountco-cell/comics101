import { describe, expect, it } from "vitest";

import { nextAttempt, progressAt, type ProgressState } from "@/components/PhotoProgress";

const at = (p: ProgressState, ms: number) => progressAt(p, p.startedAt + ms);

describe("photo progress bar", () => {
  const first: ProgressState = {
    attempt: 1,
    expectMs: 16000,
    startedAt: 1_000,
    base: 0,
    done: false,
  };

  it("rises steadily and stays under 95% until the photo arrives", () => {
    const samples = [0, 2000, 8000, 16000, 60000].map((ms) => at(first, ms));
    for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeGreaterThan(samples[i - 1]!);
    expect(at(first, 16000)).toBeGreaterThan(85);
    expect(at(first, 600000)).toBeLessThanOrEqual(95);
  });

  it("never goes backwards when a retry starts, even late in an attempt", () => {
    const late = { ...first, startedAt: Date.now() - 60000 };
    const before = progressAt(late);
    const retry = nextAttempt(late, 2, 25000);
    expect(progressAt(retry, retry.startedAt)).toBeGreaterThanOrEqual(before - 0.01);
    expect(at(retry, 25000)).toBeGreaterThan(before);
    expect(at(retry, 600000)).toBeLessThanOrEqual(99);
  });

  it("shows 100% once done", () => {
    expect(progressAt({ ...first, done: true })).toBe(100);
  });
});
