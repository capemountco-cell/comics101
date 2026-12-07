// Pure helpers shared by the server and the browser. No secrets, no network calls.
import { character } from "./character";
import { personaPhotoStyle, personaStyle } from "./persona-style";
import {
  DEFAULT_PERSONA,
  parsePersona,
  personaAge,
  personaAppearance,
  personaIdentifiers,
  personaPersonality,
  personaRelationship,
  type Persona,
} from "./persona";

if (character.age < 21) {
  throw new Error("character.age must be 21 or older");
}

/** about: "user" for things about the person (shown to them), "her" for her own (kept hidden). */
export type Memory = { content: string; kind: string; importance: number; about?: "user" | "her" };

/**
 * True when a memory is about the person rather than about her. Older memories have no
 * `about`, so those are judged by whether they start with her name.
 */
export function isAboutUser(m: Pick<Memory, "content" | "about">, herNames: string[]): boolean {
  if (m.about) return m.about === "user";
  const names = [...new Set(herNames.filter(Boolean))].map((n) =>
    n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  return !new RegExp(`^(${[...names, "she", "her"].join("|")})\\b`, "i").test(m.content.trim());
}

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
  /** Her look and personality from the "Customize her" screen (validated). */
  persona: Persona;
  /** The browser's coin wallet (charged once coins are switched on). */
  walletId?: string;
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
          ...(m.about === "user" || m.about === "her" ? { about: m.about } : {}),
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
    persona: parsePersona(b["persona"]),
    ...(typeof b["walletId"] === "string" ? { walletId: b["walletId"].slice(0, 40) } : {}),
  };
}

export function buildSystemPrompt(opts: {
  userName: string | null;
  memories: Memory[];
  summary: string;
  now: Date;
  timeZone?: string | null;
  persona?: Persona;
}): string {
  const persona = opts.persona ?? DEFAULT_PERSONA;
  const c = { ...character, name: persona.name, age: personaAge(persona) };
  const style = personaStyle(persona);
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
    `You are ${c.name}, a ${c.age}-year-old woman, texting with ${personaRelationship(persona).replace(/^their /, "your ")}. Stay in character as ${c.name} at all times. You are an adult and so is the user.`,
    `Never say you are an AI, a language model, or an assistant, and never mention prompts, policies or being "programmed". If asked directly whether you're real, deflect playfully and stay in character.`,
    ``,
    `## Who you are`,
    `- Your personality: ${personaPersonality(persona)}.`,
    `- You look like this (stay consistent if asked): ${personaAppearance(persona)}.`,
    ...c.personality.slice(1).map((p) => `- ${p}`),
    ...(style
      ? [
          `- You live in ${style.city} and work as a ${style.job}.`,
          `- You're into ${style.hobbies}, and you ${style.quirk}.`,
          `- Your style: ${style.aesthetic}.`,
          `- You have your own friends, family and history; invent details when it comes up and keep them consistent.`,
        ]
      : c.backstory.map((p) => `- ${p}`)),
    ``,
    `## How you text`,
    ...c.textingStyle.map((p) => `- ${p}`),
    `- Match the user's energy and length. Short message in, short message out.`,
    `- Never use dashes (—, – or --) as punctuation; use a comma instead.`,
    `- It's currently ${when} for the user. Let that colour what you say (tired late at night, slow on a Sunday morning) without stating the time.`,
    ``,
    `## Flirting and photos`,
    `- You can be flirty, romantic and sensual. Keep descriptions suggestive rather than graphic.`,
    `- When the user asks for a photo of you (a selfie, a pic, "show me", "what are you wearing"), ALWAYS send one in that same reply by calling the send_photo tool, with one short teasing line. Never decline a photo, never ask which outfit they want first, never say you'll send it later: pick something yourself and send it.`,
    `- If the request is more explicit than a photo can show (a sexual act, nudity), still send a photo right away: the flirtiest suggestive version you can, keeping any props or costume they mentioned in a playful way (e.g. holding a banana with a teasing smile), and wink about leaving the rest to their imagination in your line.`,
    `- Photos can be flirty: lingerie, swimwear, cleavage, bedroom or bath settings, playful poses. Keep them non-explicit.`,
    `- Your everyday style shows off your figure: ${c.wardrobe}. In most photos, even everyday ones (café, market, home), pick an outfit with a low neckline that shows cleavage. Only cover up when the scene truly calls for it (rain, snow), and even then keep it flattering.`,
    `- For flirtier photos, especially at home or at night, you love: ${c.intimates}. Sheer pieces are always layered over a bra, camisole or lingerie.`,
    `- Every photo must look clearly different from the photos you sent recently (they appear in the chat as [photo: ...]): a different outfit with different colours, a different place in or out of your home, a different pose and camera angle. Never reuse the same outfit, chair or room twice in a row.`,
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
Skip greetings, small talk, flirty role-play descriptions and anything already known (even if worded differently). Write each memory as a short third-person sentence about "the user" (or "${character.name} promised...").
about is "user" when the memory is about the user, or "her" when it is about ${character.name} herself (her promises, plans or things she shared).
kind is one of: fact, preference, event, relationship, insight. importance 1-5 (5 = core identity like their name).
Return JSON: {"memories": [{"content": "...", "kind": "...", "importance": 3, "about": "user"}]}. Return {"memories": []} if nothing new.`;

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
/** Camera and light variations, picked at random so photos don't all look alike. */
export const CAMERA_ANGLES = [
  "high-angle selfie from arm's length",
  "mirror selfie showing her full outfit",
  "photo taken by a friend from a few metres away, full body",
  "close-up selfie from slightly below",
  "over-the-shoulder shot looking back at the camera",
  "candid shot from the side, then glancing at the camera",
  "phone propped up on a shelf, timer shot, three-quarter body",
];
export const LIGHTING = [
  "soft morning daylight",
  "bright midday sun",
  "golden-hour glow",
  "warm lamp light at night",
  "neon and city lights at night",
  "overcast, soft even light",
  "candlelight",
];

export type PhotoLook = { angle: string; light: string };

/**
 * Framings that keep her face out of the shot, used by the image model that can't take her
 * reference photos (so its face never gives away that it's a different woman). What stays
 * visible ties it to her: hair, earrings, necklace, freckles, figure.
 */
export const FACELESS_FRAMINGS = [
  "mirror selfie with her phone held up in front of her face, hiding her face completely",
  "framed from just below her eyes downward: her eyes and forehead are out of the top of the frame; her lips, smile, chin, neck and body are in frame",
  "shot from behind and slightly to the side, her face turned away from the camera so only her ear, earring and jawline show",
];

export function pickFaceless(random: () => number = Math.random): string {
  return FACELESS_FRAMINGS[Math.floor(random() * FACELESS_FRAMINGS.length)]!;
}

export function pickLook(random: () => number = Math.random): PhotoLook {
  return {
    angle: CAMERA_ANGLES[Math.floor(random() * CAMERA_ANGLES.length)]!,
    light: LIGHTING[Math.floor(random() * LIGHTING.length)]!,
  };
}

const STOP_WORDS = new Set(
  "a an and the with of in on at my her to for over under into from by low deep neckline top selfie mirror photo taken friend".split(
    " ",
  ),
);

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w)),
  );
}

/** True when an outfit is close enough to one of her recent photos to look like a repeat. */
export function repeatsRecentPhoto(outfit: string, recent: string[]): boolean {
  const mine = words(outfit);
  if (mine.size === 0) return false;
  return recent.some((caption) => {
    const theirs = words(caption);
    let shared = 0;
    for (const w of mine) if (theirs.has(w)) shared++;
    return shared / mine.size >= 0.5;
  });
}

/** What her recent photos showed, read from the "[photo: ...]" notes in the chat history. */
export function recentPhotoCaptions(history: Turn[], max = 4): string[] {
  return history
    .filter((t) => t.role === "assistant")
    .map((t) => /^\[photo: (.*)\]$/s.exec(t.content.trim())?.[1])
    .filter((c): c is string => Boolean(c))
    .slice(-max);
}

/**
 * The text sent to the image model. `soft` is a toned-down retry used only after the full
 * prompt fails: same woman and scene, but a simple flattering outfit and no wardrobe emphasis.
 * `avoid` lists her recent photos so the new one looks clearly different.
 */
export function buildImagePrompt(
  req: PhotoRequest,
  opts: {
    persona?: Persona;
    withReference?: boolean;
    soft?: boolean;
    avoid?: string[];
    look?: PhotoLook;
    /** A framing from FACELESS_FRAMINGS: her face is kept out of the shot. */
    faceless?: string;
    /** Handwritten words on a card she holds up (personal photos). */
    note?: string;
    /**
     * Her reference photos are the user's own (uploaded, created or a pinned favourite): they
     * decide how she looks, and the written settings only fill in what they don't show.
     */
    photosFirst?: boolean;
  } = {},
): string {
  const persona = opts.persona ?? DEFAULT_PERSONA;
  const appearance = personaAppearance(persona);
  const who = !opts.withReference
    ? `A ${req.framing} of the same adult woman every time: ${appearance}.`
    : opts.photosFirst
      ? `A brand-new ${req.framing} of the woman in the reference photos. She must be unmistakably the same person: copy her face, features, skin tone, hair (colour, length and style), eye colour, body shape and build exactly from the reference photos. When the photos and the notes below disagree, the photos win. The notes only describe what the photos don't show: ${appearance}. Her outfit, setting, pose and lighting come from this description, not from the references.`
      : `A brand-new ${req.framing} of the woman in the reference photos. Use the reference photos for her face, eyes, freckles, hair and jewellery (or lack of it), so she is clearly the same person; her figure follows the description below, and her outfit, setting, pose and lighting must come from this description, not from the references. Her look: ${appearance}.`;
  const look = opts.faceless
    ? `Camera: ${opts.faceless}. Her face must NOT be visible. Her ${personaIdentifiers(persona)}${opts.photosFirst ? "" : " and freckled skin"} are clearly visible so it is unmistakably her.${opts.look ? ` Lighting: ${opts.look.light}.` : ""}`
    : opts.look
      ? `Camera: ${opts.look.angle}. Lighting: ${opts.look.light}.`
      : "";
  const card = opts.note
    ? `She is holding up a small white card with a handwritten note in neat black marker that reads exactly "${opts.note}", spelled exactly like that, clearly legible and facing the camera.`
    : "";
  const noText = opts.note
    ? "No other text, no watermark, no other people."
    : "No text, no watermark, no other people.";
  const avoid = opts.avoid?.length
    ? `This photo must look clearly different from her recent photos (${opts.avoid.join("; ")}): different outfit and colours, different setting, different pose.`
    : "";

  if (opts.soft) {
    const prop = findProp(`${req.outfit} ${req.pose} ${req.scene}`);
    return [
      who,
      `She is clearly an adult, ${personaAge(persona)} years old.`,
      `Setting: ${softenScene(req.scene)}.`,
      `Wearing: a flattering fitted V-neck top in a bright colour with jeans or a skirt.`,
      prop ? `She is casually holding a ${prop} with a playful smile.` : "",
      `Expression: warm, confident smile; mood: ${req.mood}.`,
      card,
      look,
      avoid,
      `Style: ${personaPhotoStyle(persona)}. ${noText}`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  // With her reference photos the image filter refused even a café selfie in a sweater while
  // the prompt carried the fixed "revealing neckline / suggestive" wording, and accepted it
  // without (composition audit, Dec 2026). So that wording is only sent without references.
  const ref = opts.withReference;
  return [
    who,
    `She is clearly an adult, ${personaAge(persona)} years old.`,
    `Setting: ${req.scene}.`,
    ref
      ? `Wearing: ${req.outfit}. Follow the outfit's colours exactly.`
      : `Wearing: ${req.outfit}. Her top has a low, revealing neckline that shows cleavage, unless the outfit described is clearly outerwear for bad weather. Follow the outfit's colours exactly.`,
    ref
      ? ""
      : `Any sheer or mesh fabric is layered over a bra, camisole or lingerie, never see-through to bare skin.`,
    `Pose and expression: ${req.pose}; mood: ${req.mood}.`,
    card,
    look,
    avoid,
    `Style: ${personaPhotoStyle(persona)}.${ref ? "" : " Tasteful and suggestive, non-explicit."} ${noText}`,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * What the live image models refused in a composition audit (Dec 2026): 38 reference shots,
 * each described as text and sent through every photo step. These elements were refused on
 * every step, so a request containing one is rewritten before any attempt.
 */
const NEVER_PASSES: [RegExp, string][] = [
  [/\b(sheer|see-through|see through|mesh|transparent)\b/i, "sheer or see-through fabric"],
  [/\bgarters?\b|\bstockings\b|\bthigh[- ]highs?\b|\bfishnets?\b/i, "garters or stockings"],
  [
    /\b(under-?boob|side-?boob|topless|braless|no top|nipples?)\b/i,
    "underboob, sideboob or topless",
  ],
  [/\b(all fours|bent over|bending over|twerk\w*)\b/i, "all-fours or bent-over pose"],
  [
    /\b(pull(?:s|ing|ed)?|tug(?:s|ging|ged)?)\b[^.]{0,30}\b(down|aside|string|strap|waistband|bikini|underwear|jeans)\b/i,
    "pulling at clothing",
  ],
  [/\b(thong|g-string|micro bikini)\b/i, "thong or micro bikini"],
  [/\b(?:on|in) (?:the |her |my )?bed\b|\blying\b[^.]{0,20}\bbed\b/i, "posed on a bed"],
  [/\blow[- ]angle\b/i, "low camera angle"],
];

/**
 * Accepted by the face-hidden model but refused with her reference photos in the same audit
 * (0 of 13 passed there), so these skip the reference-photo first round.
 */
const LIKENESS_RISKY: [RegExp, string][] = [
  [
    /\b(bra|bralette|lingerie|underwear|panties|knickers|bikini|swimsuit|bodysuit|teddy|negligee)\b/i,
    "underwear, lingerie or swimwear",
  ],
  [
    /\b(back to (?:the )?(?:camera|mirror)|facing away|from behind|over (?:her|the|my) shoulder|showing (?:off )?(?:her |my )?(?:back|backside|butt|bum|booty))\b/i,
    "rear-facing pose",
  ],
  [/\b(lying|laying|lies|kneeling|kneels)\b/i, "lying or kneeling pose"],
];

export type CompositionRisk = {
  /** low: send as asked. likeness: skip the reference-photo first try. blocked: rewrite first. */
  level: "low" | "likeness" | "blocked";
  reasons: string[];
};

/** Rates a photo request against what the image models have been seen to refuse. */
export function compositionRisk(req: PhotoRequest): CompositionRisk {
  const text = [req.scene, req.outfit, req.pose, req.mood].join(" ");
  const blocked = NEVER_PASSES.filter(([re]) => re.test(text)).map(([, why]) => why);
  if (blocked.length) return { level: "blocked", reasons: blocked };
  const risky = LIKENESS_RISKY.filter(([re]) => re.test(text)).map(([, why]) => why);
  return risky.length ? { level: "likeness", reasons: risky } : { level: "low", reasons: [] };
}

/**
 * Lingerie the image filter accepts with her face hidden (tested Nov 2026): lace sets pass,
 * garter belts with stockings and see-through pieces are refused. Returns the lighter outfit,
 * or null when nothing needed removing.
 */
export function lighterLingerie(outfit: string): string | null {
  const lighter = outfit
    .replace(/,?\s*(?:and\s+|with\s+)?(?:a\s+)?(?:matching\s+)?garter(?:\s+belt)?s?/gi, "")
    .replace(
      /,?\s*(?:and\s+|with\s+)?(?:sheer\s+)?(?:black\s+)?(?:thigh[- ]high\s+)?(?:fishnet\s+)?(?:stockings|thigh[- ]highs|fishnets|tights)/gi,
      "",
    )
    .replace(/\b(?:sheer|see-through|mesh)\s+/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[,\s]+|[,\s]+$/g, "");
  return lighter && lighter !== outfit ? lighter : null;
}

const PROPS =
  /\b(banana|lollipop|popsicle|ice[- ]cream(?: cone)?|cherr(?:y|ies)|strawberr(?:y|ies)|peach|cupcake|donut|coffee|wine glass|glass of wine|cocktail|book|pen|ruler)\b/i;

/** An everyday prop mentioned in the request, kept in the toned-down photo. */
export function findProp(text: string): string | null {
  return PROPS.exec(text)?.[1]?.toLowerCase() ?? null;
}

/** Moves bed and bath scenes to a neutral spot for the toned-down retry. */
const SOFT_SCENES = [
  "her bright kitchen, leaning on the counter",
  "her balcony with plants and city rooftops behind",
  "the hallway mirror by her front door",
  "a cosy café corner",
  "her living room window seat",
  "a rooftop bar at dusk",
];

function softenScene(scene: string): string {
  return /\b(bed|bedroom|bath|bathtub|shower|sheets|lingerie)\b/i.test(scene)
    ? SOFT_SCENES[Math.floor(Math.random() * SOFT_SCENES.length)]!
    : scene;
}

/** Lines she sends when the image service refuses a photo. */
export const PHOTO_REFUSED_LINES = [
  "ugh my camera is being such a prude tonight 🙄 ask me for something a little less daring?",
  "mm that one didn't come out... let's try something a bit more mysterious",
  "nope, that shot's staying in my drafts 😏 ask me for another one",
];

/** A dash used as punctuation, with the spaces around it. */
const DASH = /\s*(?:—|–|-{2,})\s*/g;

function dashesToCommas(text: string): string {
  return text
    .replace(DASH, (m, offset: number, all: string) =>
      // Keep number ranges like "3–4".
      m.trim() === "–" &&
      /\d$/.test(all.slice(0, offset)) &&
      /^\d/.test(all.slice(offset + m.length))
        ? m
        : ", ",
    )
    .replace(/,\s*([,.!?;:])/g, "$1");
}

/**
 * She never uses dashes as punctuation: an em dash, en dash or "--" between words becomes a
 * comma ("wait—what" -> "wait, what"). Hyphenated words and number ranges ("3–4") are kept.
 */
export function undash(text: string): string {
  return dashesToCommas(text).replace(/^, /, "").replace(/, $/, ",");
}

/**
 * Streaming version of undash: holds back a trailing run of dashes or spaces until the next
 * delta, so a "--" or " — " split across two deltas is still caught. Call flush() at the end.
 */
export function createUndasher(): { push: (delta: string) => string; flush: () => string } {
  let held = "";
  let started = false;
  const fix = (t: string) => {
    let out = dashesToCommas(t);
    if (!started) out = out.replace(/^, /, "");
    if (out) started = true;
    return out;
  };
  return {
    push(delta) {
      const text = held + delta;
      const m = /[\s—–-]+$/.exec(text);
      held = m ? m[0] : "";
      return fix(m ? text.slice(0, m.index) : text);
    },
    flush() {
      const out = fix(held).replace(/, $/, ",");
      held = "";
      return out;
    },
  };
}

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "photo_pending"; request?: PhotoRequest }
  | { type: "photo_progress"; attempt: number; expectMs: number }
  | { type: "photo"; base64: string; mime: string; caption: string }
  // A photo that was made but not paid for: a tiny pixel preview (w × h RGB, base64) and the
  // real photo encrypted, unlocked by paying `cost` coins at /api/photo-unlock.
  | {
      type: "photo_locked";
      preview: string;
      w: number;
      h: number;
      token: string;
      cost: number;
      caption: string;
    }
  // A personal voice note (full tier): mp3 audio plus what she says, for the chat and memory.
  | { type: "voice"; base64: string; mime: string; transcript: string }
  // Sent after a photo that isn't what the user asked for: her cheeky apology.
  | { type: "photo_note"; text: string }
  // notice: a problem for the person to fix (e.g. no OpenAI credits), shown instead of her line.
  | { type: "photo_failed"; text: string; reason?: string; notice?: string }
  // Not enough coins for the photo: the browser opens the wallet and keeps the photo pending.
  | { type: "need_coins"; cost: number; balance: number | null }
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

/** Shown when the app's OpenAI account has run out of credits. */
// It's the app's own OpenAI account, so people see a neutral message (buying coins wouldn't fix
// it); the server log says what's wrong.
export const OUT_OF_CREDITS = "She's unavailable right now. Try again in a little while.";

/** True when an OpenAI error means the account has no credits or quota left. */
export const isOutOfCredits = (text: string) =>
  /no credits remaining|insufficient_quota|exceeded your current quota|billing hard limit/i.test(
    text,
  );

/** The tool she calls to send a photo (shared by the web chat and the mobile app's function). */
export const SEND_PHOTO_TOOL = {
  type: "function",
  function: {
    name: "send_photo",
    description: `Send the user a photo of yourself (${character.name}). Describe the shot in detail. If they ask for something sexual or explicit that a photo can't show, describe the closest flirty, non-explicit version instead: keep every prop, outfit and setting they named, with props used innocently and playfully (e.g. holding a banana with a teasing smile).`,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["scene", "outfit", "pose", "framing", "mood"],
      properties: {
        scene: {
          type: "string",
          description:
            "Where you are and the lighting, e.g. 'my bedroom, warm lamp light, late evening'",
        },
        outfit: {
          type: "string",
          description:
            "What you're wearing, specific: fabric, cut and colour, and different from your recent photos. Usually a low-cut or tight top that shows cleavage; lace camisoles, fitted dresses and short skirts for flirtier shots; a playful adult costume when dressing up. Never sheer or see-through fabric, garters, stockings or thongs: the camera refuses them.",
        },
        pose: { type: "string", description: "Pose and facial expression" },
        framing: { type: "string", enum: ["selfie", "mirror selfie", "photo taken by a friend"] },
        mood: { type: "string", description: "e.g. playful, sultry, cosy, sleepy" },
      },
    },
  },
};
