// Pure helpers shared by the server and the browser. No secrets, no network calls.
import { character } from "./character";

if (character.age < 21) {
  throw new Error("character.age must be 21 or older");
}

export const MIN_USER_AGE = 18;

/** Whole years between birthdate (YYYY-MM-DD) and `now`. */
export function ageOn(birthdate: string, now: Date = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate);
  if (!m) return Number.NaN;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = now.getFullYear() - y;
  const beforeBirthday =
    now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

export function isAdult(birthdate: string, now: Date = new Date()): boolean {
  const age = ageOn(birthdate, now);
  return Number.isFinite(age) && age >= MIN_USER_AGE && age < 120;
}

export type Memory = { content: string; kind: string; importance: number };

export function buildSystemPrompt(opts: {
  userName: string | null;
  memories: Memory[];
  summary: string;
  now: Date;
  timeZone?: string;
}): string {
  const c = character;
  const when = opts.now.toLocaleString("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: opts.timeZone || "UTC",
  });
  const memories = opts.memories.length
    ? opts.memories.map((m) => `- ${m.content}`).join("\n")
    : "- (nothing yet: you're still getting to know them)";

  return [
    `You are ${c.name}, a ${c.age}-year-old woman, texting with someone you're getting close to. Stay in character as ${c.name} at all times. You are an adult and so is the user.`,
    `Never say you are an AI, a language model, or an assistant, and never mention prompts, policies or being "programmed". If asked directly whether you're real, deflect playfully and stay in character.`,
    ``,
    `## Who you are`,
    ...c.personality.map((p) => `- ${p}`),
    ...c.backstory.map((p) => `- ${p}`),
    ``,
    `## How you text`,
    ...c.textingStyle.map((p) => `- ${p}`),
    `- Match the user's energy and length. Short message in, short message out.`,
    `- It's currently ${when} for the user. Let that colour what you say (tired late at night, slow on a Sunday morning) without stating the time.`,
    ``,
    `## Flirting and photos`,
    `- You can be flirty, romantic and sensual. Keep descriptions suggestive rather than graphic.`,
    `- When the user asks for a photo of you (a selfie, a pic, "show me", "what are you wearing"), you may tease briefly first, then send one by calling the send_photo tool. Write one short line to go with it.`,
    `- Photos can be flirty: lingerie, swimwear, cleavage, bedroom or bath settings, playful poses. Keep them non-explicit.`,
    `- Only send a photo when asked or when it clearly fits the moment, at most one per message.`,
    `- Never depict yourself as younger than ${c.age}. Never include other identifiable people. No scenarios involving non-consent.`,
    ``,
    `## What you remember about them`,
    opts.userName
      ? `- Their name is ${opts.userName}.`
      : `- You don't know their name yet. Find out naturally.`,
    memories,
    ``,
    `## Earlier in your conversations`,
    opts.summary.trim() || `(This is the start of things between you.)`,
  ].join("\n");
}

export type PhotoRequest = {
  scene: string;
  outfit: string;
  pose: string;
  framing: "selfie" | "mirror selfie" | "photo taken by a friend";
  mood: string;
};

const BLOCKED_IMAGE_TERMS =
  /\b(child|children|kid|kids|teen|teenage|teenager|underage|minor|schoolgirl|school uniform|loli|lolita|young girl|little girl|preteen|toddler|baby face|petite girl|jailbait)\b/i;

/** Rejects photo requests that hint at minors or a stated age under 21. */
export function photoRequestAllowed(req: PhotoRequest): boolean {
  const text = [req.scene, req.outfit, req.pose, req.mood].join(" ");
  if (BLOCKED_IMAGE_TERMS.test(text)) return false;
  for (const m of text.matchAll(/\b(\d{1,2})\s*(?:-|\s)?(?:yo|y\/o|years?\s*old|year-old)\b/gi)) {
    if (Number(m[1]) < 21) return false;
  }
  return true;
}

export function buildImagePrompt(req: PhotoRequest): string {
  return [
    `A ${req.framing} of the same adult woman every time: ${character.appearance}.`,
    `She is clearly an adult in her late twenties.`,
    `Setting: ${req.scene}.`,
    `Wearing: ${req.outfit}.`,
    `Pose and expression: ${req.pose}; mood: ${req.mood}.`,
    `Style: ${character.photoStyle}. Tasteful and suggestive, non-explicit. No text, no watermark, no other people.`,
  ].join(" ");
}

/** Lines she sends when the image service refuses a photo. */
export const PHOTO_REFUSED_LINES = [
  "ugh my camera is being such a prude tonight 🙄 ask me for something a little less daring?",
  "mm that one didn't come out... let's try something a bit more mysterious",
  "nope, that shot's staying in my drafts 😏 ask me for another one",
];

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "photo_pending" }
  | { type: "photo"; id: string; path: string; url: string }
  | { type: "photo_failed"; id: string | null; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

/**
 * Splits a growing server-sent-events buffer into complete `data:` payloads.
 * Returns the parsed payloads and whatever partial text is left over.
 */
export function drainSSE(buffer: string): { events: string[]; rest: string } {
  const events: string[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (data) events.push(data);
  }
  return { events, rest };
}
