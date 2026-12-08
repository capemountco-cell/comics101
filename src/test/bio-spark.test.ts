import { describe, expect, it } from "vitest";

import { BIO_FORMATS, BIO_ODDITIES, bioSpark } from "@/lib/bio-spark";

describe("bioSpark", () => {
  it("draws from every format and oddity", () => {
    expect(bioSpark(() => 0)).toEqual({ format: BIO_FORMATS[0], oddity: BIO_ODDITIES[0] });
    expect(bioSpark(() => 0.9999)).toEqual({
      format: BIO_FORMATS[BIO_FORMATS.length - 1],
      oddity: BIO_ODDITIES[BIO_ODDITIES.length - 1],
    });
  });

  it("gives a deck of 12 cards distinct angles almost every time", () => {
    // A fixed seeded generator, so the test is deterministic.
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const sparks = Array.from({ length: 12 }, () => bioSpark(rand));
    const combos = new Set(sparks.map((s) => `${s.format}|${s.oddity}`));
    expect(combos.size).toBeGreaterThanOrEqual(11);
  });

  it("has no repeated entries", () => {
    expect(new Set(BIO_FORMATS).size).toBe(BIO_FORMATS.length);
    expect(new Set(BIO_ODDITIES).size).toBe(BIO_ODDITIES.length);
  });
});
