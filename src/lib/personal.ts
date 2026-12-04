// Personal orders: a photo of her holding a handwritten note with the customer's name, in a
// scene they pick, and (full tier) a voice note where she says their name and their message.
// Shared by the browser (the order sheet) and the server (which validates and charges).
import { COIN_PRICES } from "./coins";
import { photoRequestAllowed, type PhotoRequest } from "./companion";

export type PersonalTier = "quick" | "full";

export const PERSONAL_TIERS: {
  id: PersonalTier;
  label: string;
  detail: string;
  cost: number;
}[] = [
  {
    id: "quick",
    label: "Quick",
    detail: "A photo of her holding a handwritten note with your name",
    cost: COIN_PRICES.personalQuick,
  },
  {
    id: "full",
    label: "Full",
    detail: "The photo plus a voice note: she says your name and your message",
    cost: COIN_PRICES.personalFull,
  },
];

export const personalCost = (tier: PersonalTier) =>
  tier === "full" ? COIN_PRICES.personalFull : COIN_PRICES.personalQuick;

/** Scenes to pick from. Each is a composition the image models accept with her references. */
export const PERSONAL_SCENES: {
  id: string;
  label: string;
  emoji: string;
  request: Omit<PhotoRequest, "pose">;
}[] = [
  {
    id: "cafe",
    label: "Café date",
    emoji: "☕",
    request: {
      scene: "a cosy café table by the window, soft morning light, latte on the table",
      outfit: "a fitted cream knit top with a gold necklace",
      framing: "selfie",
      mood: "sweet",
    },
  },
  {
    id: "beach",
    label: "Beach sunset",
    emoji: "🌅",
    request: {
      scene: "a beach at golden hour, the sea and sunset behind her",
      outfit: "a flowy white sundress with thin straps",
      framing: "photo taken by a friend",
      mood: "playful",
    },
  },
  {
    id: "night-out",
    label: "Night out",
    emoji: "🍸",
    request: {
      scene: "a stylish cocktail bar, warm low lights and bokeh behind her",
      outfit: "a fitted black satin dress with a low neckline",
      framing: "selfie",
      mood: "flirty",
    },
  },
  {
    id: "mirror",
    label: "Mirror selfie",
    emoji: "🪞",
    request: {
      scene: "her apartment's full-length mirror, warm lamp light, evening",
      outfit: "a fitted ribbed tank top and high-waisted jeans",
      framing: "mirror selfie",
      mood: "flirty",
    },
  },
  {
    id: "kitchen",
    label: "Cooking for you",
    emoji: "🍝",
    request: {
      scene: "her bright kitchen, pasta on the stove, afternoon light",
      outfit: "an off-the-shoulder top with an apron tied at the waist",
      framing: "photo taken by a friend",
      mood: "cosy",
    },
  },
  {
    id: "rooftop",
    label: "City rooftop",
    emoji: "🌃",
    request: {
      scene: "a city rooftop at dusk, skyline lights behind her",
      outfit: "a fitted red dress and a light jacket over her shoulders",
      framing: "selfie",
      mood: "romantic",
    },
  },
];

export const NAME_MAX = 20;
export const MESSAGE_MAX = 160;
export const CUSTOM_SCENE_MAX = 160;

/**
 * The name written on her note. Letters (any alphabet), spaces, apostrophes, hyphens and
 * dots only, so the card shows a name and nothing else. Returns null if nothing usable is left.
 */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{M} .'’-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || name.length > NAME_MAX || !/\p{L}/u.test(name)) return null;
  return name;
}

/** Free text for her voice message or a custom scene: one line, trimmed, capped. */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  return Array.from(raw, (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The handwritten note on the card. */
export const noteText = (name: string) => `For ${name} ♡`;

/** The photo request for an order: a preset scene, or a custom one written by the customer. */
export function personalPhotoRequest(sceneId: string, customScene: string): PhotoRequest | null {
  const preset = PERSONAL_SCENES.find((s) => s.id === sceneId);
  const pose =
    "holding up a small white card with a handwritten note towards the camera with one hand, smiling warmly at the camera";
  if (preset) return { ...preset.request, pose };
  if (sceneId !== "custom" || !customScene) return null;
  const req: PhotoRequest = {
    scene: customScene,
    outfit: "a fitted outfit that suits the setting, in a flattering colour",
    pose,
    framing: "selfie",
    mood: "flirty",
  };
  return photoRequestAllowed(req) ? req : null;
}

/** Rejects names and messages that hint at minors (the same rule as photo requests). */
export function personalTextAllowed(...texts: string[]): boolean {
  return photoRequestAllowed({
    scene: texts.join(" "),
    outfit: "",
    pose: "",
    framing: "selfie",
    mood: "",
  });
}
