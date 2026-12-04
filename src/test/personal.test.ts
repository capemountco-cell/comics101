import { describe, expect, it } from "vitest";

import { buildImagePrompt } from "@/lib/companion";
import {
  cleanName,
  cleanText,
  noteText,
  personalCost,
  personalPhotoRequest,
  personalTextAllowed,
} from "@/lib/personal";
import { COIN_PRICES } from "@/lib/coins";
import { parseOrder } from "@/server/personal-endpoint";

describe("personal orders", () => {
  it("keeps only a name for the note", () => {
    expect(cleanName("  Jean-Luc ")).toBe("Jean-Luc");
    expect(cleanName("José")).toBe("José");
    expect(cleanName("Mike<script>")).toBe("Mikescript");
    expect(cleanName("1234")).toBeNull();
    expect(cleanName("a".repeat(21))).toBeNull();
    expect(cleanName(42)).toBeNull();
  });

  it("flattens free text to one capped line", () => {
    expect(cleanText("hi\n\nthere\u0007", 100)).toBe("hi there");
    expect(cleanText("x".repeat(300), 160)).toHaveLength(160);
  });

  it("prices the two tiers", () => {
    expect(personalCost("quick")).toBe(COIN_PRICES.personalQuick);
    expect(personalCost("full")).toBe(COIN_PRICES.personalFull);
    expect(COIN_PRICES.personalFull).toBeGreaterThan(COIN_PRICES.personalQuick);
  });

  it("builds a scene request and refuses unknown or minor-hinting scenes", () => {
    expect(personalPhotoRequest("cafe", "")?.pose).toMatch(/handwritten note/);
    expect(personalPhotoRequest("nope", "")).toBeNull();
    expect(personalPhotoRequest("custom", "")).toBeNull();
    expect(personalPhotoRequest("custom", "a ski lodge by the fire")?.scene).toBe(
      "a ski lodge by the fire",
    );
    expect(personalPhotoRequest("custom", "dressed as a schoolgirl in class")).toBeNull();
    expect(personalTextAllowed("Sam", "she is 17 years old")).toBe(false);
  });

  it("writes the note into every prompt and allows only that text", () => {
    const req = personalPhotoRequest("beach", "")!;
    for (const opts of [{ withReference: true }, {}, { soft: true }, { faceless: "from behind" }]) {
      const p = buildImagePrompt(req, { ...opts, note: noteText("Alex") });
      expect(p).toContain('reads exactly "For Alex ♡"');
      expect(p).toContain("No other text");
      expect(p).not.toContain("No text,");
    }
    expect(buildImagePrompt(req, {})).toContain("No text, no watermark");
  });

  it("validates orders", () => {
    expect(parseOrder({ tier: "quick", name: "", sceneId: "cafe" })).toMatch(/name/);
    expect(parseOrder({ tier: "quick", name: "Sam", sceneId: "zzz" })).toBe("Pick a scene.");
    const quick = parseOrder({ tier: "quick", name: "Sam", sceneId: "cafe", message: "hi" });
    expect(typeof quick).toBe("object");
    expect(quick).toMatchObject({ tier: "quick", name: "Sam", message: "" });
    const full = parseOrder({
      tier: "full",
      name: "Sam",
      sceneId: "rooftop",
      message: " miss you ",
    });
    expect(full).toMatchObject({ tier: "full", message: "miss you" });
  });
});
