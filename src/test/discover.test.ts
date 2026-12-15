import { describe, expect, it } from "vitest";

import { DECK_SIZE, buildDeck, parseFilters } from "@/lib/discover";
import { DEFAULT_VOICE_ID, VOICES, parseVoice } from "@/lib/voices";

describe("Discover deck", () => {
  it("deals 11 women after card 1, each with her own name, all in Hope's voice", () => {
    const deck = buildDeck(12345, {}, "Elena");
    expect(deck).toHaveLength(DECK_SIZE - 1);
    expect(new Set(deck.map((w) => w.persona.name)).size).toBe(deck.length);
    expect(deck.map((w) => w.persona.name)).not.toContain("Elena");
    for (const w of deck) expect(w.voice).toBe(DEFAULT_VOICE_ID);
    for (const w of deck) expect(w.persona.relationship).toBe("stranger");
  });

  it("is the same deck for the same seed", () => {
    expect(buildDeck(7)).toEqual(buildDeck(7));
  });

  it("keeps the filters", () => {
    const deck = buildDeck(99, { ethnicity: "latina", hairColor: "auburn" });
    for (const w of deck) {
      expect(w.persona.ethnicity).toBe("latina");
      expect(w.persona.hairColor).toBe("auburn");
    }
  });

  it("drops unknown filters and voices", () => {
    expect(parseFilters({ ethnicity: "martian", age: "26-30", bust: "huge" })).toEqual({
      age: "26-30",
    });
    expect(parseVoice("not-a-voice")).toBeUndefined();
    // Every voice but Hope is ignored, even one of the old Discover voices.
    expect(parseVoice("DFsSziEcElk6CchtHxRP")).toBeUndefined();
    expect(VOICES.map((v) => v.id)).toEqual([DEFAULT_VOICE_ID]);
  });
});

describe("endless Discover", () => {
  it("deals later batches with new ids and no recent names repeated", async () => {
    const { BATCH_SIZE } = await import("@/lib/discover");
    const first = buildDeck(4242, {}, "Elena");
    const next = buildDeck(
      4242,
      {},
      "Elena",
      1 + BATCH_SIZE,
      first.map((w) => w.persona.name),
    );
    expect(next).toHaveLength(BATCH_SIZE);
    expect(next[0]!.id).toBe(`${(4242).toString(36)}-${1 + BATCH_SIZE}`);
    const ids = new Set([...first, ...next].map((w) => w.id));
    expect(ids.size).toBe(first.length + next.length);
    expect(next.map((w) => w.persona)).not.toEqual(first.map((w) => w.persona));
  });

  it("keeps names in her own culture even when one filter is dealt many times", () => {
    let taken: string[] = [];
    for (let from = 1; from < 60; from += 11) {
      const batch = buildDeck(9, { ethnicity: "middle-eastern" }, "", from, taken);
      taken = [...taken, ...batch.map((w) => w.persona.name)];
    }
    expect(taken).not.toContain("Chloe");
    expect(new Set(taken.slice(0, 16)).size).toBeGreaterThan(12);
  });
});

describe("Discover messages", () => {
  it("never shows the browser's raw network error", async () => {
    const { friendlyError } = await import("@/lib/discover-client");
    expect(friendlyError(new TypeError("Load failed")).message).toBe(
      "The connection dropped. Trying again…",
    );
    expect(friendlyError(new TypeError("Failed to fetch")).message).toMatch(/connection dropped/);
    expect(friendlyError(new Error("Slow down a little.")).message).toBe("Slow down a little.");
  });
});

describe("match openers", () => {
  it("vary between women of the same personality and stay the same for one woman", async () => {
    const { matchOpener, legacyMatchOpener } = await import("@/lib/discover-client");
    const { DEFAULT_PERSONA } = await import("@/lib/persona");
    const deck = buildDeck(777, {}, "Elena").map((w) => ({ ...w.persona, personality: "bold" }));
    const lines = deck.map(matchOpener);
    expect(new Set(lines).size).toBeGreaterThan(1);
    for (const p of deck) {
      expect(matchOpener(p)).toBe(matchOpener(p));
      expect(matchOpener(p)).toContain(p.name);
    }
    expect(legacyMatchOpener({ ...DEFAULT_PERSONA, name: "Amira", personality: "bold" })).toBe(
      "Amira here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉",
    );
  });
});
