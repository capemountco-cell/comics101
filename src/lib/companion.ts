// Pure helpers shared by the server and the browser. No secrets, no network calls.
import { character } from "./character";

if (character.age < 21) {
  throw new Error("character.age must be 21 or older");
}

export type Memory = { content: string; kind: string; importance: number };
export type Turn = { role: "user" | "assistant"; content: string };

/** What the browser sends with every message. The server keeps nothing. */
export type ChatRequest = {
  message: string;
  history: Turn[];
  memories: Memory[];
  summary: string;
  userName: string | null;
  timeZone: string | null;
  /** Older messages the browser wants folded into the summary, if any. */
  toSummarize: Turn[];
};

export const LIMITS = {
  message: 4000,
  history: 40,
  memories: 200,
  memoryLength: 500,
  summary: 5000,
  toSummarize: 60,
};

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

const turns = (v: unknown, max: number): Turn[] =>
  Array.isArray(v)
    ? v
        .slice(-max)
        .filter(
          (t): t is Turn =>
            !!t &&
            typeof t === "object" &&
            ((t as Turn).role === "user" || (t as Turn).role === "assistant") &&
            typeof (t as Turn).content === "string",
        )
        .map((t) => ({ role: t.role, content: t.content.slice(0, LIMITS.message) }))
    : [];

/** Validates and trims an untrusted request body. Returns null when unusable. */
export function parseChatRequest(body: unknown): ChatRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const message = str(b["message"], LIMITS.message + 1).trim();
  if (!message || message.length > LIMITS.message) return null;
  const memories = Array.isArray(b["memories"])
    ? (b["memories"] as unknown[])
        .slice(0, LIMITS.memories)
        .filter((m): m is Memory => !!m && typeof (m as Memory).content === "string")
        .map((m) => ({
          content: m.content.slice(0, LIMITS.memoryLength),
          kind: typeof m.kind === "string" ? m.kind.slice(0, 20) : "fact",
          importance: Number(m.importance) || 3,
        }))
    : [];
  return {
    message,
    history: turns(b["history"], LIMITS.history),
    memories,
    summary: str(b["summary"], LIMITS.summary),
    userName: str(b["userName"], 40).trim() || null,
    timeZone: str(b["timeZone"], 60) || null,
    toSummarize: turns(b["toSummarize"], LIMITS.toSummarize),
  };
}

export function buildSystemPrompt(opts: {
  userName: string | null;
  memories: Memory[];
  summary: string;
  now: Date;
  timeZone?: string | null;
}): string {
  const c = character;
  let when: string;
  try {
    when = opts.now.toLocaleString("en-US", {
      weekday: "long",
      hour: "numeric",
      minute: "2-digit",
      timeZone: opts.timeZone || "UTC",
    });
  } catch {
    when = opts.now.toUTCString();
  }
  const memories = opts.memories.length
    ? [...opts.memories]
        .sort((a, b) => b.importance - a.importance)
        .map((m) => `- ${m.content}`)
        .join("\n")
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
    `- Your everyday style shows off your figure: ${c.wardrobe}. In most photos, even everyday ones (café, market, home), pick an outfit with a low neckline that shows cleavage. Only cover up when the scene truly calls for it (rain, snow), and even then keep it flattering.`,
    `- For flirtier photos, especially at home or at night, you love: ${c.intimates}. Sheer pieces are always layered over a bra, camisole or lingerie.`,
    `- You enjoy dressing up and cosplay when asked: ${c.dressUp}. If they name a character from a film, show or game, wear your own costume inspired by it (colours and vibe) instead of an exact copy, and describe it that way. Never anything that looks young, like school uniforms.`,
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

export const MEMORY_EXTRACTION_PROMPT = `You maintain ${character.name}'s long-term memory about the person she is texting.
From the latest exchange, extract NEW durable facts worth remembering for weeks: their name, job, family, friends, pets, plans and dates, likes and dislikes, what they find attractive, how they're feeling about life, running jokes, and insights about their personality. Also note promises ${character.name} made.
Skip greetings, small talk and anything already known (even if worded differently). Write each memory as a short third-person sentence about "the user" (or "${character.name} promised...").
kind is one of: fact, preference, event, relationship, insight. importance 1-5 (5 = core identity like their name).
Return JSON: {"memories": [{"content": "...", "kind": "...", "importance": 3}]}. Return {"memories": []} if nothing new.`;

export const SUMMARY_PROMPT = `You keep a running diary-style summary of ${character.name}'s relationship with the user, written from her point of view in the past tense.
Merge the new messages into the existing summary. Keep emotional beats, inside jokes, plans, photos she sent and how the relationship is developing. Drop filler. Stay under 350 words.
Return JSON: {"summary": "..."}`;

export const MEMORY_KINDS = ["fact", "preference", "event", "relationship", "insight"] as const;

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

/**
 * The text sent to the image model. `soft` is a toned-down retry used only after the full
 * prompt fails: same woman and scene, but a simple flattering outfit and no wardrobe emphasis.
 */
export function buildImagePrompt(
  req: PhotoRequest,
  opts: { withReference?: boolean; soft?: boolean } = {},
): string {
  const who = opts.withReference
    ? `A brand-new ${req.framing} of the woman in the reference photos. Keep her exact face, blue-grey eyes, freckles, hair and gold jewelry so she is clearly the same person. Do not copy the reference photos' backgrounds, outfits or poses. Her look: ${character.appearance}.`
    : `A ${req.framing} of the same adult woman every time: ${character.appearance}.`;

  if (opts.soft) {
    return [
      who.replace(", curvy figure with a full bust", ", curvy figure"),
      `She is clearly an adult in her late twenties.`,
      `Setting: ${softenScene(req.scene)}.`,
      `Wearing: a flattering fitted V-neck top with jeans or a skirt.`,
      `Expression: warm, confident smile; mood: ${req.mood}.`,
      `Style: ${character.photoStyle}. No text, no watermark, no other people.`,
    ].join(" ");
  }

  return [
    who,
    `She is clearly an adult in her late twenties.`,
    `Setting: ${req.scene}.`,
    `Wearing: ${req.outfit}. Her top has a low, revealing neckline that shows cleavage (her usual style: ${character.wardrobe}), unless the outfit described is clearly outerwear for bad weather.`,
    `Any sheer or mesh fabric is layered over a bra, camisole or lingerie, never see-through to bare skin.`,
    `Pose and expression: ${req.pose}; mood: ${req.mood}.`,
    `Style: ${character.photoStyle}. Tasteful and suggestive, non-explicit. No text, no watermark, no other people.`,
  ].join(" ");
}

/** Moves bed and bath scenes to a neutral spot for the toned-down retry. */
function softenScene(scene: string): string {
  return /\b(bed|bedroom|bath|bathtub|shower|sheets|lingerie)\b/i.test(scene)
    ? "her cosy living room with plants, warm lamp light"
    : scene;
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
  | { type: "photo_progress"; attempt: number; expectMs: number }
  | { type: "photo"; base64: string; mime: string; caption: string }
  | { type: "photo_failed"; text: string; reason?: string }
  | { type: "done" }
  | { type: "memories"; items: Memory[] }
  | { type: "summary"; text: string }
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
