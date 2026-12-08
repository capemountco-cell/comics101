import { describe, expect, it } from "vitest";
import { buildDeck } from "@/lib/discover";
import { DEFAULT_PERSONA, jewelryFor, personaAppearance, personaJewelry } from "@/lib/persona";

const NAMES = ["Isha", "Yuna", "Tara", "Sofia", "Amara", "Lena", "Mia", "Zara", "Noor", "Camila"];

describe("personaJewelry", () => {
  it("keeps Elena's fish necklace for Elena only", () => {
    expect(personaJewelry(DEFAULT_PERSONA)).toMatch(/fish pendant/);
    for (const name of NAMES)
      expect(personaJewelry({ ...DEFAULT_PERSONA, name })).not.toMatch(/fish/);
  });
  it("is stable per name and different for every woman", () => {
    const picks = NAMES.map((name) => personaJewelry({ ...DEFAULT_PERSONA, name }));
    expect(personaJewelry({ ...DEFAULT_PERSONA, name: " isha " })).toBe(picks[0]);
    expect(new Set(picks).size).toBe(NAMES.length);
  });
  it("says exactly where her earrings go, so no extra piercings appear", () => {
    for (const name of NAMES) {
      const j = personaJewelry({ ...DEFAULT_PERSONA, name });
      expect(j).not.toContain("{m}");
      if (!/no earrings/.test(j)) expect(j).toMatch(/earlobe/);
    }
  });
  it("never deals two women with the same earrings", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const deck = buildDeck(seed, {}, "Elena");
      const ears = deck.map((w) => jewelryFor(w.persona.name).ears);
      expect(new Set(ears).size, `seed ${seed}`).toBe(ears.length);
      // The next batch keeps clear of the last one's earrings too.
      const next = buildDeck(
        seed,
        {},
        "Elena",
        12,
        deck.map((w) => w.persona.name),
      );
      const all = [...ears, ...next.map((w) => jewelryFor(w.persona.name).ears)];
      expect(new Set(all).size, `seed ${seed} batch 2`).toBe(all.length);
    }
  });
  it("leaves jewellery out on request", () => {
    expect(personaAppearance({ ...DEFAULT_PERSONA, name: "Isha" }, { jewelry: false })).not.toMatch(
      /jewel|earring|necklace|chain/,
    );
  });
});
