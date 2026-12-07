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
