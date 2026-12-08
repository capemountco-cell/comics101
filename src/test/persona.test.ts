import { describe, expect, it } from "vitest";

import { buildImagePrompt, buildSystemPrompt, type PhotoRequest } from "@/lib/companion";
import {
  AGE_RANGES,
  DEFAULT_PERSONA,
  PERSONA_OPTIONS,
  parsePersona,
  personaAge,
  personaAppearance,
} from "@/lib/persona";

const req: PhotoRequest = {
  scene: "a café",
  outfit: "red dress",
  pose: "smiling",
  framing: "selfie",
  mood: "flirty",
};

describe("persona options", () => {
  it("only offers adult ages, starting at 20", () => {
    for (const o of PERSONA_OPTIONS.age) {
      const [lo, hi] = AGE_RANGES[o.id]!;
      expect(lo).toBeGreaterThanOrEqual(20);
      expect(hi).toBeGreaterThanOrEqual(lo);
      expect(o.label).toBe(`${lo}–${hi}`);
    }
    expect(PERSONA_OPTIONS.age.some((o) => /teen/i.test(o.label + o.prompt))).toBe(false);
  });

  it("rejects unknown or young-sounding values and cleans the name", () => {
    const p = parsePersona({
      age: "teen",
      ethnicity: "made-up",
      name: "<b>Mia</b>!!",
      bust: "huge",
    });
    expect(p.age).toBe(DEFAULT_PERSONA.age);
    expect(p.ethnicity).toBe(DEFAULT_PERSONA.ethnicity);
    expect(p.bust).toBe("huge");
    expect(p.name).toBe("bMiab");
    expect(personaAge(p)).toBeGreaterThanOrEqual(21);
  });
});

describe("persona in prompts", () => {
  const mia = parsePersona({
    name: "Mia",
    ethnicity: "latina",
    hairColor: "black",
    hairStyle: "curly",
    eyes: "brown",
    age: "31-35",
  });

  it("gives each ethnicity its own skin tone", () => {
    expect(personaAppearance(parsePersona({ name: "Imani", ethnicity: "black" }))).toMatch(
      /deep brown skin/,
    );
    expect(personaAppearance(mia)).toMatch(/golden-tan Latina skin/);
    expect(personaAppearance(parsePersona({ name: "Freya", ethnicity: "nordic" }))).toMatch(
      /fair Nordic skin/,
    );
  });

  it("describes her chosen look", () => {
    const a = personaAppearance(mia);
    expect(a).toMatch(/34-year-old Latina woman/);
    expect(a).toMatch(/glossy black hair, [^,]*(curl|coil|ringlet)/);
    expect(a).toMatch(/brown eyes/);
  });

  it("uses her name and look in the chat instructions", () => {
    const p = buildSystemPrompt({
      userName: null,
      memories: [],
      summary: "",
      now: new Date(),
      persona: mia,
    });
    expect(p).toMatch(/You are Mia, a 34-year-old woman/);
    expect(p).toMatch(/Latina/);
  });

  it("uses her look in photos, including face-hidden ones", () => {
    expect(buildImagePrompt(req, { persona: mia })).toMatch(/Latina woman/);
    expect(buildImagePrompt(req, { persona: mia, faceless: "from behind" })).toMatch(
      /glossy black hair/,
    );
  });
});

describe("how close to her photos", () => {
  it("accepts the three levels and defaults to balanced", async () => {
    const { parseCloseness } = await import("@/server/portrait");
    expect(parseCloseness("subtle")).toBe("subtle");
    expect(parseCloseness("full")).toBe("full");
    expect(parseCloseness("anything")).toBe("balanced");
    expect(parseCloseness(undefined)).toBe("balanced");
  });
});

describe("tattoos", () => {
  it("has none by default and adds them only when chosen", () => {
    expect(personaAppearance(DEFAULT_PERSONA)).toMatch(/no tattoos/);
    expect(personaAppearance(parsePersona({ tattoos: "several" }))).toMatch(/sleeve/);
    expect(parsePersona({ tattoos: "face" }).tattoos).toBe("none");
  });
});

describe("ages", () => {
  it("keeps Elena at her own age and spreads everyone else across her band", async () => {
    const { DEFAULT_PERSONA, personaAge } = await import("@/lib/persona");
    expect(personaAge(DEFAULT_PERSONA)).toBe(27);
    const ages = ["Mia", "Ava", "Zoe", "Lena", "Sofia", "Nora", "Ines"].map((name) =>
      personaAge({ ...DEFAULT_PERSONA, name, age: "21-25" }),
    );
    for (const a of ages) expect(a >= 20 && a <= 24).toBe(true);
    expect(new Set(ages).size).toBeGreaterThan(2);
  });

  it("deals mostly women under 30, with every band showing up", async () => {
    const { buildDeck } = await import("@/lib/discover");
    const { personaAge } = await import("@/lib/persona");
    const ages = Array.from({ length: 20 }, (_, i) => buildDeck(1000 + i))
      .flat()
      .map((w) => personaAge(w.persona));
    const under30 = ages.filter((a) => a < 30).length / ages.length;
    expect(under30).toBeGreaterThan(0.6);
    expect(Math.min(...ages)).toBe(20);
    expect(Math.max(...ages)).toBeGreaterThanOrEqual(35);
  });
});
