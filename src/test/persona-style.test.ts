import { describe, expect, it } from "vitest";
import { buildDeck } from "@/lib/discover";
import { DEFAULT_PERSONA, personaAppearance } from "@/lib/persona";
import { personaLocation, personaStyle } from "@/lib/persona-style";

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

describe("variety across a deck", () => {
  const deck = [1, 2, 3].flatMap((seed) => buildDeck(seed * 7919)).map((w) => w.persona);
  const styles = deck.map((p) => personaStyle(p)!);

  it("rarely dresses two women in one batch the same", () => {
    // Outfits come from each woman's own look, not the deck, so a repeat is possible (about 1
    // batch in 20). Keep it at most that rare.
    let repeats = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const outfits = buildDeck(seed).map((w) => personaStyle(w.persona)!.outfit);
      if (new Set(outfits).size < outfits.length) repeats++;
    }
    expect(repeats).toBeLessThanOrEqual(14);
  });

  it("gives each woman her own face, scene and expression", () => {
    expect(new Set(styles.map((s) => s.face)).size).toBe(styles.length);
    expect(new Set(styles.map((s) => s.portrait.scene)).size).toBeGreaterThan(15);
    expect(new Set(styles.map((s) => s.expression)).size).toBeGreaterThan(10);
  });

  it("leaves most women un-tattooed and gives the rest their own designs", () => {
    const many = [...Array(20).keys()].flatMap((i) => buildDeck(i + 100)).map((w) => w.persona);
    const none = many.filter((p) => p.tattoos === "none").length;
    expect(none / many.length).toBeGreaterThan(0.4);
    const designs = many.filter((p) => p.tattoos === "small").map((p) => personaStyle(p)!.tattoo);
    expect(new Set(designs).size).toBeGreaterThan(designs.length * 0.6);
  });

  it("never asks for a tongue-out face", () => {
    for (const s of styles) expect(s.expression).not.toMatch(/tongue/);
  });

  it("puts her face and her own tattoos in her look", () => {
    const p = deck.find((x) => x.tattoos !== "none")!;
    const look = personaAppearance(p);
    expect(look).toContain(personaStyle(p)!.face);
    expect(look).toContain(personaStyle(p)!.tattoo);
    expect(look).not.toMatch(/sleeve on one forearm and a script tattoo/);
  });
});

describe("hair variety", () => {
  const many = [...Array(20).keys()].flatMap((i) => buildDeck(i + 500)).map((w) => w.persona);

  it("deals braids rarely", () => {
    const braids = many.filter((p) => p.hairStyle === "braids").length;
    expect(braids / many.length).toBeLessThan(0.16);
  });

  it("gives women with the same hairstyle different versions of it", () => {
    for (const style of ["braids", "long-wavy", "bob"]) {
      const hair = many.filter((p) => p.hairStyle === style).map((p) => personaStyle(p)!.hair);
      expect(new Set(hair).size).toBeGreaterThan(Math.min(4, hair.length - 1));
    }
  });

  it("puts her own hair in her look", () => {
    const p = many[0]!;
    expect(personaAppearance(p)).toContain(personaStyle(p)!.hair);
  });
});

describe("personaLocation", () => {
  const woman = { ...DEFAULT_PERSONA, name: "Leila", ethnicity: "middle-eastern" };
  it("shows where she lives as a dating profile does, matching her chat city", () => {
    const loc = personaLocation(woman);
    expect(loc).toMatch(/^[A-Za-z ]+, [A-Za-z]+$/);
    const city = personaStyle(woman)!.city;
    if (/USA|Canada|Australia/.test(loc)) expect(loc).toMatch(/^[A-Z]{2,3}, /);
    else expect(loc.startsWith(city)).toBe(true);
  });
  it("gives Elena her own home", () => {
    expect(personaLocation(DEFAULT_PERSONA)).toBe("Lisbon, Portugal");
  });
  it("is the same every time for the same woman", () => {
    expect(personaLocation(woman)).toBe(personaLocation({ ...woman }));
  });
});
