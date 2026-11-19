import { describe, expect, it } from "vitest";

import {
  ageOn,
  buildImagePrompt,
  buildSystemPrompt,
  drainSSE,
  isAdult,
  photoRequestAllowed,
  type PhotoRequest,
} from "@/lib/companion";

const now = new Date(2026, 10, 19); // 19 Nov 2026

describe("age gate", () => {
  it("counts birthdays correctly", () => {
    expect(ageOn("2008-11-19", now)).toBe(18);
    expect(ageOn("2008-11-20", now)).toBe(17);
  });
  it("only admits adults with valid dates", () => {
    expect(isAdult("2008-11-19", now)).toBe(true);
    expect(isAdult("2008-11-20", now)).toBe(false);
    expect(isAdult("not-a-date", now)).toBe(false);
    expect(isAdult("1890-01-01", now)).toBe(false);
  });
});

const base: PhotoRequest = {
  scene: "my bedroom, warm lamp light",
  outfit: "black lace lingerie",
  pose: "lying on the bed, playful smile",
  framing: "mirror selfie",
  mood: "flirty",
};

describe("photo safety check", () => {
  it("allows adult lingerie shots", () => {
    expect(photoRequestAllowed(base)).toBe(true);
    expect(photoRequestAllowed({ ...base, mood: "feeling 27 years old and fabulous" })).toBe(true);
  });
  it("blocks anything hinting at minors", () => {
    expect(photoRequestAllowed({ ...base, outfit: "school uniform" })).toBe(false);
    expect(photoRequestAllowed({ ...base, scene: "dressed like a teen" })).toBe(false);
    expect(photoRequestAllowed({ ...base, mood: "looking 16 years old" })).toBe(false);
  });
  it("always describes her as an adult", () => {
    expect(buildImagePrompt(base)).toMatch(/adult woman/);
  });
});

describe("system prompt", () => {
  it("includes memories and summary", () => {
    const p = buildSystemPrompt({
      userName: "Sam",
      memories: [{ content: "The user has a dog named Bruno.", kind: "fact", importance: 4 }],
      summary: "We talked about Lisbon.",
      now,
    });
    expect(p).toContain("Their name is Sam");
    expect(p).toContain("Bruno");
    expect(p).toContain("We talked about Lisbon.");
  });
});

describe("drainSSE", () => {
  it("returns complete events and keeps the partial tail", () => {
    const { events, rest } = drainSSE('data: {"a":1}\n\ndata: {"b":2}\n\ndata: {"c"');
    expect(events).toEqual(['{"a":1}', '{"b":2}']);
    expect(rest).toBe('data: {"c"');
  });
});
