import { describe, expect, it } from "vitest";

import {
  buildImagePrompt,
  buildSystemPrompt,
  drainSSE,
  photoRequestAllowed,
  type PhotoRequest,
} from "@/lib/companion";

const now = new Date(2026, 10, 19); // 19 Nov 2026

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

describe("photo wardrobe", () => {
  it("asks for her usual low-cut style in every photo prompt", () => {
    expect(buildImagePrompt(base)).toMatch(/low, revealing neckline/);
    expect(buildImagePrompt(base, { withReference: true })).toMatch(/low, revealing neckline/);
  });
  it("still keeps photos non-explicit", () => {
    expect(buildImagePrompt(base)).toMatch(/non-explicit/);
  });
});

describe("outfit preferences", () => {
  const prompt = buildSystemPrompt({ userName: null, memories: [], summary: "", now });
  it("tells her about lingerie, stockings and dress-up", () => {
    expect(prompt).toMatch(/garter belts/);
    expect(prompt).toMatch(/stockings/);
    expect(prompt).toMatch(/cosplay/);
  });
  it("keeps sheer pieces layered and blocks costumes that look young", () => {
    expect(buildImagePrompt({ ...base, outfit: "sheer black blouse" })).toMatch(
      /layered over a bra/,
    );
    expect(photoRequestAllowed({ ...base, outfit: "schoolgirl cosplay" })).toBe(false);
    expect(photoRequestAllowed({ ...base, outfit: "French maid costume with stockings" })).toBe(
      true,
    );
  });
});

describe("toned-down photo retry", () => {
  const spicy: PhotoRequest = {
    scene: "my bedroom, lamp light",
    outfit: "black lace bralette and garter belt with stockings",
    pose: "lying on the bed",
    framing: "mirror selfie",
    mood: "sultry",
  };
  it("drops the lingerie and bed scene but keeps her look", () => {
    const soft = buildImagePrompt(spicy, { soft: true });
    expect(soft).not.toMatch(/garter|bralette|stockings|revealing|lying on the bed/);
    expect(soft).toMatch(/living room/);
    expect(soft).toMatch(/honey-blonde/);
  });
  it("keeps everyday scenes as they are", () => {
    expect(buildImagePrompt({ ...spicy, scene: "a café terrace" }, { soft: true })).toMatch(
      /café terrace/,
    );
  });
});
