import { describe, expect, it } from "vitest";

import { buildImagePrompt, buildSystemPrompt, type PhotoRequest } from "@/lib/companion";
import {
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
  it("only offers adult ages, starting at 21", () => {
    for (const o of PERSONA_OPTIONS.age)
      expect(Number(o.prompt.slice(0, 2))).toBeGreaterThanOrEqual(21);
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

  it("gives each ethnicity its own skin tone instead of the default freckles", () => {
    expect(personaAppearance(parsePersona({ ethnicity: "black" }))).toMatch(/deep brown skin/);
    expect(personaAppearance(parsePersona({ ethnicity: "black" }))).not.toMatch(/freckles/);
    expect(personaAppearance(mia)).toMatch(/golden-tan Latina skin/);
    expect(personaAppearance(parsePersona({ ethnicity: "nordic" }))).toMatch(
      /fair Nordic skin with a few freckles/,
    );
  });

  it("describes her chosen look", () => {
    const a = personaAppearance(mia);
    expect(a).toMatch(/33-year-old Latina woman/);
    expect(a).toMatch(/glossy black hair, big natural curls/);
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
    expect(p).toMatch(/You are Mia, a 33-year-old woman/);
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
