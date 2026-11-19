import { describe, expect, it } from "vitest";

import { extendPattern, samePattern } from "@/lib/pattern";
import { deriveVault, open, seal } from "@/lib/vault";

const build = (dots: number[]) => dots.reduce<number[]>((p, d) => extendPattern(p, d), []);

describe("extendPattern", () => {
  it("adds dots in order and ignores repeats", () => {
    expect(build([0, 1, 1, 6])).toEqual([0, 1, 6]);
  });
  it("fills in dots jumped over on a straight line", () => {
    expect(build([0, 4])).toEqual([0, 1, 2, 3, 4]); // across the top row
    expect(build([0, 24])).toEqual([0, 6, 12, 18, 24]); // diagonal
    expect(build([0, 12])).toEqual([0, 6, 12]);
    expect(build([0, 11])).toEqual([0, 11]); // knight-style move: nothing in between
  });
  it("does not re-add a jumped dot that was already used", () => {
    expect(build([2, 0, 4])).toEqual([2, 1, 0, 3, 4]);
  });
  it("compares patterns by order", () => {
    expect(samePattern([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(samePattern([1, 2, 3], [3, 2, 1])).toBe(false);
  });
});

describe("vault keys", () => {
  const salt = new Uint8Array(16).fill(7);

  it("gives the same vault for the same pattern and a different one otherwise", async () => {
    const a = await deriveVault([0, 1, 2, 7], salt);
    const b = await deriveVault([0, 1, 2, 7], salt);
    const c = await deriveVault([0, 1, 2, 8], salt);
    expect(a.id).toBe(b.id);
    expect(a.id).not.toBe(c.id);
    expect(a.id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("encrypts so only the matching pattern can read it", async () => {
    const right = await deriveVault([5, 6, 7, 12], salt);
    const wrong = await deriveVault([5, 6, 7, 13], salt);
    const sealed = await seal(right.key, { hello: "Sam" });
    expect(await open(right.key, sealed)).toEqual({ hello: "Sam" });
    await expect(open(wrong.key, sealed)).rejects.toBeTruthy();
  });
});
