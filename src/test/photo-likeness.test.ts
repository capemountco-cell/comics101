import { describe, expect, it, vi } from "vitest";

import { buildImagePrompt, type PhotoRequest } from "@/lib/companion";
import { DEFAULT_PERSONA } from "@/lib/persona";
import { decodeReferences, MAX_REFERENCES, referencesFor } from "@/server/photos";
import { openaiKey } from "@/server/openai";

const req: PhotoRequest = {
  scene: "a café terrace",
  outfit: "a red sundress",
  pose: "smiling at the camera",
  framing: "selfie",
  mood: "playful",
};
const blob = (s: string) => new Blob([s], { type: "image/jpeg" });

describe("photo likeness", () => {
  it("lets her own photos decide her look over the written settings", () => {
    const p = buildImagePrompt(req, { withReference: true, photosFirst: true });
    expect(p).toContain("the photos win");
    expect(p).not.toContain("freckles, hair and gold jewellery");
  });

  it("keeps the default wording for the default look", () => {
    const p = buildImagePrompt(req, { withReference: true });
    expect(p).toContain("freckles, hair and jewellery (or lack of it)");
  });

  it("sends a pinned photo first, with her custom portraits, up to the limit", async () => {
    const custom = [blob("a"), blob("b"), blob("c"), blob("d")];
    const anchor = blob("pin");
    const { references, photosFirst } = await referencesFor(
      "http://x",
      DEFAULT_PERSONA,
      custom,
      anchor,
    );
    expect(references[0]).toBe(anchor);
    expect(references).toHaveLength(MAX_REFERENCES);
    expect(photosFirst).toBe(true);
  });

  it("accepts up to four reference photos from the browser", () => {
    const one = btoa("x");
    expect(decodeReferences([one, one, one, one, one])).toHaveLength(4);
  });
});

describe("OpenAI key", () => {
  it("uses this project's own key over the shared one", () => {
    vi.stubEnv("OPENAI_API_KEY", "shared");
    vi.stubEnv("OMEGLE_OPENAI_KEY", "mine");
    expect(openaiKey()).toBe("mine");
    vi.stubEnv("OMEGLE_OPENAI_KEY", "");
    expect(openaiKey()).toBe("shared");
    vi.unstubAllEnvs();
  });
});
