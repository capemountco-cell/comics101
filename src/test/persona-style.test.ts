import { describe, expect, it } from "vitest";
import { buildDeck } from "@/lib/discover";
import { DEFAULT_PERSONA, personaAppearance } from "@/lib/persona";
import { personaStyle } from "@/lib/persona-style";

describe("personaStyle", () => {
  it("leaves Elena's own look alone", () => {
    expect(personaStyle(DEFAULT_PERSONA)).toBeNull();
    expect(personaAppearance(DEFAULT_PERSONA)).toMatch(/freckles/);
  });

  it("is stable for the same woman", () => {
    const [w] = buildDeck(42);
    expect(personaStyle(w!.persona)).toEqual(personaStyle(w!.persona));
  });

  it("makes the women in a deck clearly different from each other", () => {
    const styles = buildDeck(1234).map((w) => personaStyle(w.persona)!);
    for (const key of ["aesthetic", "job", "city", "makeup", "feature"] as const) {
      expect(new Set(styles.map((s) => s[key])).size).toBeGreaterThan(5);
    }
    expect(new Set(styles.map((s) => s.portrait.scene)).size).toBeGreaterThan(5);
  });

  it("puts her style in her look", () => {
    const [w] = buildDeck(7);
    const s = personaStyle(w!.persona)!;
    const look = personaAppearance(w!.persona);
    expect(look).toContain(s.aesthetic);
    expect(look).toContain(s.makeup);
    expect(look).not.toMatch(/minimal no-makeup look, .*her style/);
  });
});
