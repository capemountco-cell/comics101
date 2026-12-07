import { describe, expect, it } from "vitest";

import { DECK_SIZE, buildDeck, parseFilters } from "@/lib/discover";
import { DEFAULT_VOICE_ID, VOICES, parseVoice } from "@/lib/voices";

describe("Discover deck", () => {
  it("deals 11 women after card 1, each with her own name and voice", () => {
    const deck = buildDeck(12345, {}, "Elena");
    expect(deck).toHaveLength(DECK_SIZE - 1);
    expect(new Set(deck.map((w) => w.persona.name)).size).toBe(deck.length);
    expect(deck.map((w) => w.persona.name)).not.toContain("Elena");
    expect(new Set(deck.map((w) => w.voice)).size).toBe(deck.length);
    expect(deck.map((w) => w.voice)).not.toContain(DEFAULT_VOICE_ID);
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
    expect(parseVoice(VOICES[3]!.id)).toBe(VOICES[3]!.id);
  });
});
