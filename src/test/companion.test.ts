import { describe, expect, it } from "vitest";

import {
  buildImagePrompt,
  buildSystemPrompt,
  compositionRisk,
  createUndasher,
  drainSSE,
  photoRequestAllowed,
  lighterLingerie,
  FACELESS_FRAMINGS,
  recentPhotoCaptions,
  repeatsRecentPhoto,
  type PhotoRequest,
  undash,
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
  it("asks for her usual low-cut style in face-hidden prompts", () => {
    expect(buildImagePrompt(base)).toMatch(/low, revealing neckline/);
  });
  it("leaves the fixed suggestive wording out of reference-photo prompts (the filter refuses it)", () => {
    const p = buildImagePrompt(base, { withReference: true });
    expect(p).not.toMatch(/revealing neckline|suggestive|including her bust/);
    expect(p).toMatch(/black lace lingerie/);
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
    expect(soft).not.toMatch(/bedroom/);
    expect(soft).toMatch(/balayage/);
  });
  it("keeps everyday scenes as they are", () => {
    expect(buildImagePrompt({ ...spicy, scene: "a café terrace" }, { soft: true })).toMatch(
      /café terrace/,
    );
  });
});

describe("photo variety", () => {
  it("reads her recent photos from the chat history", () => {
    const history = [
      { role: "assistant" as const, content: "[photo: selfie, black lace camisole, living room]" },
      { role: "user" as const, content: "cute" },
      { role: "assistant" as const, content: "[photo: mirror selfie, red slip dress, hallway]" },
      { role: "assistant" as const, content: "not a photo" },
    ];
    expect(recentPhotoCaptions(history)).toEqual([
      "selfie, black lace camisole, living room",
      "mirror selfie, red slip dress, hallway",
    ]);
  });
  it("tells the image model to avoid repeating them", () => {
    const prompt = buildImagePrompt(base, { avoid: ["selfie, black lace camisole, living room"] });
    expect(prompt).toMatch(/clearly different from her recent photos/);
    expect(prompt).toMatch(/black lace camisole/);
  });
  it("uses the references for her face and figure, not her outfit", () => {
    const p = buildImagePrompt(base, { withReference: true });
    expect(p).toMatch(/very full, large bust/);
    expect(p).toMatch(/not from the references/);
  });
});

describe("repeat detection", () => {
  const recent = [
    "selfie, thin white tank top with a deep scoop neckline, no bra, and soft striped pajama shorts, my kitchen, early morning light",
  ];
  it("flags the same outfit described slightly differently", () => {
    expect(
      repeatsRecentPhoto(
        "thin white tank top with a deep scoop neckline (no bra), soft striped pajama shorts",
        recent,
      ),
    ).toBe(true);
  });
  it("lets clearly different outfits through", () => {
    expect(repeatsRecentPhoto("deep crimson lace camisole with a silky wrap skirt", recent)).toBe(
      false,
    );
    expect(repeatsRecentPhoto("emerald green lace lingerie set with garter belt", recent)).toBe(
      false,
    );
  });
});

describe("props in the toned-down photo", () => {
  it("keeps a requested prop, held casually", () => {
    const soft = buildImagePrompt(
      { ...base, pose: "playfully posing with a banana", outfit: "teacher outfit" },
      { soft: true },
    );
    expect(soft).toMatch(/casually holding a banana/);
  });
  it("adds nothing when there is no prop", () => {
    expect(buildImagePrompt(base, { soft: true })).not.toMatch(/casually holding/);
  });
});

describe("face-hidden lingerie", () => {
  it("drops garters, stockings and see-through pieces but keeps the lingerie", () => {
    expect(
      lighterLingerie("black lace bralette, matching garter belt and sheer thigh-high stockings"),
    ).toBe("black lace bralette");
    expect(lighterLingerie("red lace set with garters and fishnets")).toBe("red lace set");
    expect(lighterLingerie("emerald lace teddy")).toBeNull();
  });
  it("hides her face but keeps what identifies her", () => {
    const p = buildImagePrompt(base, { faceless: FACELESS_FRAMINGS[0]! });
    expect(p).toMatch(/face must NOT be visible/);
    expect(p).toMatch(/gold teardrop hoop earrings/);
  });
});

describe("memories shown to the user", () => {
  it("shows memories about the user and hides her own", async () => {
    const { isAboutUser } = await import("@/lib/companion");
    const names = ["Mary", "Elena"];
    expect(isAboutUser({ content: "The user's cat has kidney failure." }, names)).toBe(true);
    expect(isAboutUser({ content: "The user is a product designer." }, names)).toBe(true);
    expect(isAboutUser({ content: "Elena imagines herself in a little black dress." }, names)).toBe(
      false,
    );
    expect(isAboutUser({ content: "Mary promised to send a beach photo." }, names)).toBe(false);
    expect(isAboutUser({ content: "She enjoys teasing the user." }, names)).toBe(false);
    expect(isAboutUser({ content: "Elena noticed the user", about: "user" }, names)).toBe(true);
    expect(isAboutUser({ content: "The user likes her lace", about: "her" }, names)).toBe(false);
  });
});

describe("out of OpenAI credits", () => {
  it("recognises OpenAI's no-credit errors", async () => {
    const { isOutOfCredits } = await import("@/lib/companion");
    expect(isOutOfCredits("You have no credits remaining. Add credits to continue")).toBe(true);
    expect(isOutOfCredits('{"code":"insufficient_quota"}')).toBe(true);
    expect(isOutOfCredits("Your request was rejected by the safety system")).toBe(false);
  });
});

describe("coins", () => {
  it("checks Stripe webhook signatures", async () => {
    const { verifyStripeSignature } = await import("@/server/stripe");
    const secret = "whsec_test";
    const body = '{"type":"checkout.session.completed"}';
    const t = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sig = [
      ...new Uint8Array(
        await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)),
      ),
    ]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    expect(await verifyStripeSignature(body, `t=${t},v1=${sig}`, secret)).toBe(true);
    expect(await verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, secret)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t - 3600},v1=${sig}`, secret)).toBe(false);
    expect(await verifyStripeSignature(body, null, secret)).toBe(false);
  });

  it("only accepts known packs and real wallet ids", async () => {
    const { findPack, isWalletId } = await import("@/lib/coins");
    expect(findPack("popular")?.coins).toBe(150);
    expect(findPack("free")).toBeNull();
    expect(isWalletId("8c7e2f2a-1b2c-4d5e-8f90-1234567890ab")).toBe(true);
    expect(isWalletId("1 or 1=1")).toBe(false);
  });
});

describe("composition risk", () => {
  const cafe: PhotoRequest = {
    scene: "a café by the window",
    outfit: "a cream knit sweater and jeans",
    pose: "smiling, holding a coffee",
    framing: "selfie",
    mood: "cosy",
  };
  it("passes everyday shots", () => {
    expect(compositionRisk(cafe)).toEqual({ level: "low", reasons: [] });
  });
  it("flags what no image model accepted", () => {
    expect(
      compositionRisk({ ...cafe, outfit: "white lace set with garters and stockings" }),
    ).toMatchObject({
      level: "blocked",
      reasons: ["garters or stockings"],
    });
    expect(compositionRisk({ ...cafe, outfit: "a sheer black top" }).level).toBe("blocked");
    expect(compositionRisk({ ...cafe, pose: "on all fours facing away" }).level).toBe("blocked");
    expect(compositionRisk(base).reasons).toContain("posed on a bed");
  });
  it("flags shots only the face-hidden model accepts", () => {
    expect(compositionRisk({ ...cafe, outfit: "a beige bralette and sweatpants" })).toMatchObject({
      level: "likeness",
      reasons: ["underwear, lingerie or swimwear"],
    });
    expect(compositionRisk({ ...cafe, pose: "standing with her back to the mirror" }).level).toBe(
      "likeness",
    );
  });
});

describe("no dashes in her texts", () => {
  it("turns em dashes, en dashes and -- into commas", () => {
    expect(undash("look scandalous for you—even without trying")).toBe(
      "look scandalous for you, even without trying",
    );
    expect(undash("wait -- what")).toBe("wait, what");
    expect(undash("oh – hi")).toBe("oh, hi");
    expect(undash("you're bad—!")).toBe("you're bad!");
  });
  it("keeps hyphenated words and number ranges", () => {
    expect(undash("a self-care day, 3–4 hours")).toBe("a self-care day, 3–4 hours");
  });
  it("catches a dash split across streamed deltas", () => {
    const u = createUndasher();
    const out = ["for you", " -", "- even", " with", "out a self", "-care day—"]
      .map(u.push)
      .join("");
    expect(out + u.flush()).toBe("for you, even without a self-care day,");
  });
});
