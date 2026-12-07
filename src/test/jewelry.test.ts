import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONA, JEWELRY, personaAppearance, personaJewelry } from "@/lib/persona";

describe("personaJewelry", () => {
  it("keeps Elena's fish necklace for Elena only", () => {
    expect(personaJewelry(DEFAULT_PERSONA)).toMatch(/fish pendant/);
    for (const name of ["Isha", "Yuna", "Tara", "Sofia", "Amara", "Lena", "Mia", "Zara"]) {
      const j = personaJewelry({ ...DEFAULT_PERSONA, name });
      expect(j).not.toMatch(/fish/);
      expect(JEWELRY).toContain(j);
    }
  });
  it("is stable per name and varies between women", () => {
    const names = [
      "Isha",
      "Yuna",
      "Tara",
      "Sofia",
      "Amara",
      "Lena",
      "Mia",
      "Zara",
      "Noor",
      "Camila",
    ];
    const picks = names.map((name) => personaJewelry({ ...DEFAULT_PERSONA, name }));
    expect(personaJewelry({ ...DEFAULT_PERSONA, name: "Isha" })).toBe(picks[0]);
    expect(new Set(picks).size).toBeGreaterThan(4);
  });
  it("leaves jewellery out on request", () => {
    expect(personaAppearance({ ...DEFAULT_PERSONA, name: "Isha" }, { jewelry: false })).not.toMatch(
      /jewel|earring|necklace|chain/,
    );
  });
});
