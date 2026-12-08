// POST /api/discover: the free parts of the Discover deck (see lib/discover).
//   {action: "card", persona}                    -> SSE {type: "card", portrait, sig, blurb}
//   {action: "photo", persona, kind, portrait+sig | references?} -> SSE {type: "photo", image}
//   {action: "hello", persona, voice}            -> {base64, mime, transcript}
// Nothing is stored here: the app keeps what comes back. Every use is free but capped per day
// (per wallet, or per IP without one). A profile photo can only be made from a portrait this
// server made (`sig`), so nobody can feed it someone else's photo.
import { isWalletId } from "@/lib/coins";
import { isOutOfCredits, OUT_OF_CREDITS, type PhotoRequest, undash } from "@/lib/companion";
import {
  DISCOVER_PER_MINUTE,
  type DiscoverKind,
  PROFILE_PHOTOS,
  type ProfilePhotoKind,
} from "@/lib/discover";
import { bioSpark } from "@/lib/bio-spark";
import { cleanText } from "@/lib/personal";
import {
  parsePersona,
  personaAge,
  personaAppearance,
  personaLabel,
  personaPersonality,
  type Persona,
} from "@/lib/persona";
import { parseVoice } from "@/lib/voices";

import { herVoice } from "./her-voice";
import { chatJSON, env } from "./openai";
import { screenReferences } from "./moderation";
import { decodeReferences, makePhoto, referencesFor, toBase64 } from "./photos";
import { freshPortrait, isPortraitOutOfCredits } from "./portrait";
import { personaExpression, personaStyle } from "@/lib/persona-style";

/** The three profile shots. Outdoors, the background is blurred and nobody else is in it. */
const BASE_SHOTS: Record<ProfilePhotoKind, PhotoRequest> = {
  bikini: {
    scene:
      "a sunny beach at golden hour, the sea and sand softly blurred behind her, an empty stretch of beach with nobody else around",
    outfit: "a stylish bikini in a bright colour",
    pose: "standing at the water's edge, one hand in her hair, smiling at the camera",
    framing: "photo taken by a friend",
    mood: "carefree and confident",
  },
  lingerie: {
    scene: "her bedroom in soft morning window light, by a tall mirror",
    outfit: "a matching lace lingerie set: bralette and high-waisted briefs",
    pose: "standing by the mirror, glancing at the camera with a soft smile",
    framing: "mirror selfie",
    mood: "confident",
  },
  casual: {
    scene:
      "a sunny city street with a café terrace, the street behind her blurred, no other people in focus",
    outfit: "a casual summer outfit: fitted top and denim shorts, sunglasses pushed up in her hair",
    pose: "holding an iced coffee, laughing, walking toward the camera",
    framing: "photo taken by a friend",
    mood: "relaxed and playful",
  },
};

const BLURB_PROMPT = `You write the one-line bio on a dating-app style profile for a fictional adult AI companion. Every profile must sound like a different woman wrote it, so build the line around the FORMAT and the ODDITY you are given (you may also use her job or hobbies). Rules: one or two short sentences, under 24 words, in her own first-person voice; funny, silly or specific beats sweet; flirty is fine but never explicit; no emojis, no dashes, no quotation marks, no hashtags; don't start with her name or with an adjective describing her; never use "by day", "by night", "lover of", "passionate about", "sweet" or "adventurous". Reply as JSON: {"blurb": "..."}`;

const HELLO_PROMPT = `You write a 10-second voice note (about 25 spoken words) a fictional adult woman leaves for a man who is looking at her profile in a dating-style app. She introduces herself by first name, says one specific, playful thing about herself, and ends with a flirty invitation to swipe right and say hi. Warm and teasing, never explicit. Natural speech with commas and full stops. No emojis, no stage directions, no dashes, no quotation marks. Reply as JSON: {"script": "..."}`;

/** Her three profile shots in her own settings and outfits (Elena keeps the defaults). */
function profileShot(kind: ProfilePhotoKind, p: Persona): PhotoRequest {
  const base = BASE_SHOTS[kind];
  const s = personaStyle(p);
  if (!s) return base;
  if (kind === "bikini")
    return {
      ...base,
      scene: `${s.swim.scene}, softly blurred behind her, nobody else around`,
      outfit: s.swim.outfit,
      pose: `standing in the sun, with ${personaExpression(p, "swim")}`,
    };
  if (kind === "lingerie")
    return {
      ...base,
      scene: s.lingerie.scene,
      outfit: s.lingerie.outfit,
      pose: `posing for the camera, with ${personaExpression(p, "lingerie")}`,
    };
  return {
    ...base,
    scene: `${s.casualScene}, the background softly blurred, no other people in focus`,
    outfit: s.casualOutfit,
    pose: `candid and natural, with ${personaExpression(p, "casual")}`,
  };
}

const describe = (p: Persona) => {
  const s = personaStyle(p);
  return [
    `Name: ${p.name}`,
    `Age: ${personaAge(p)}`,
    `Look: ${personaAppearance(p, { jewelry: false })}`,
    `Personality: ${personaLabel("personality", p.personality)}, ${personaPersonality(p)}`,
    ...(s
      ? [
          `Lives in: ${s.city}`,
          `Job: ${s.job}`,
          `Into: ${s.hobbies}`,
          `A detail about her: she ${s.quirk}`,
        ]
      : []),
  ].join("\n");
};

// ---------- burst cap ----------
// Discover has no daily limit; this only stops one device from firing off dozens a minute.

const recentUse = new Map<string, number[]>();

async function sha(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Takes one use; returns the key to give it back with, or null when this minute's are spent. */
async function take(
  request: Request,
  walletId: unknown,
  kind: DiscoverKind,
): Promise<string | null> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const key = `${isWalletId(walletId) ? walletId : `ip:${(await sha(ip)).slice(0, 40)}`}:${kind}`;
  const now = Date.now();
  const used = (recentUse.get(key) ?? []).filter((t) => now - t < 60_000);
  if (used.length >= DISCOVER_PER_MINUTE[kind]) return null;
  if (recentUse.size > 5000) recentUse.clear();
  recentUse.set(key, [...used, now]);
  return key;
}

/** Gives a use back when nothing came out. */
async function giveBack(key: string, _kind: DiscoverKind): Promise<void> {
  const used = recentUse.get(key);
  if (used?.length) used.pop();
}

// ---------- portrait signatures ----------

let signKey: Promise<CryptoKey> | null = null;

function portraitKey(): Promise<CryptoKey> {
  const secret =
    env("PHOTO_LOCK_SECRET") ||
    env("WALLET_DB_SERVICE_KEY") ||
    env("OMEGLE_OPENAI_KEY") ||
    env("OPENAI_API_KEY");
  if (!secret) throw new Error("No secret to sign portraits with.");
  signKey ??= crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`omegle-discover-v1:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  return signKey;
}

export async function signPortrait(bytes: Uint8Array): Promise<string> {
  const sig = await crypto.subtle.sign(
    "HMAC",
    await portraitKey(),
    bytes as Uint8Array<ArrayBuffer>,
  );
  return toBase64(new Uint8Array(sig));
}

export async function portraitSigned(bytes: Uint8Array, sig: string): Promise<boolean> {
  try {
    const raw = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify(
      "HMAC",
      await portraitKey(),
      raw,
      bytes as Uint8Array<ArrayBuffer>,
    );
  } catch {
    return false;
  }
}

// ---------- responses ----------

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const LIMIT_MESSAGE = "Slow down a little, she's still getting ready.";

/** Streams one result with keep-alives (images take up to a minute or two). */
function stream(work: () => Promise<Record<string, unknown>>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      try {
        write(`data: ${JSON.stringify(await work())}\n\n`);
      } catch (err) {
        console.error(err);
        const message =
          isPortraitOutOfCredits(err) || isOutOfCredits(String(err))
            ? OUT_OF_CREDITS
            : "She's camera-shy right now. Try again in a moment.";
        write(`data: ${JSON.stringify({ type: "error", message })}\n\n`);
      } finally {
        clearInterval(keepAlive);
        closed = true;
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

async function blurbFor(p: Persona): Promise<string> {
  try {
    const spark = bioSpark();
    const r = await chatJSON<{ blurb?: string }>(
      BLURB_PROMPT,
      `${describe(p)}\nFORMAT: ${spark.format}\nODDITY: she ${spark.oddity}`,
      { temperature: 1 },
    );
    const b = undash(cleanText(r.blurb, 200));
    if (b) return b;
  } catch (err) {
    console.error(err);
  }
  return `${personaLabel("personality", p.personality)} and easy to talk to, with a laugh you'll want to hear again.`;
}

const MAX_PORTRAIT_CHARS = 4_000_000;

export async function handleDiscover(request: Request): Promise<Response> {
  let raw: Record<string, unknown>;
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const persona = parsePersona(raw["persona"]);
  const action = raw["action"];

  if (action === "card") {
    const key = await take(request, raw["walletId"], "card");
    if (!key) return json(429, { error: LIMIT_MESSAGE });
    return stream(async () => {
      const [bytes, blurb] = await Promise.all([freshPortrait(persona), blurbFor(persona)]);
      if (!bytes) {
        await giveBack(key, "card");
        throw new Error("No portrait came out");
      }
      return { type: "card", portrait: toBase64(bytes), sig: await signPortrait(bytes), blurb };
    });
  }

  if (action === "photo") {
    const kind = PROFILE_PHOTOS.find((k) => k === raw["kind"]);
    if (!kind) return json(400, { error: "Unknown photo." });
    const portrait = typeof raw["portrait"] === "string" ? raw["portrait"] : "";
    const sig = typeof raw["sig"] === "string" ? raw["sig"] : "";
    // A new face: only from a portrait this server made. Her main chat: her own portraits
    // (screened like every reference photo) or, with none, her default photos.
    let signed: Blob | null = null;
    if (portrait || sig) {
      let bytes: Uint8Array;
      try {
        if (portrait.length > MAX_PORTRAIT_CHARS) throw new Error("too big");
        bytes = Uint8Array.from(atob(portrait), (c) => c.charCodeAt(0));
      } catch {
        return json(400, { error: "Unknown photo." });
      }
      if (!(await portraitSigned(bytes, sig))) return json(400, { error: "Unknown photo." });
      signed = new Blob([bytes as BlobPart], { type: "image/png" });
    }
    const key = await take(request, raw["walletId"], "photo");
    if (!key) return json(429, { error: LIMIT_MESSAGE });
    const origin = new URL(request.url).origin;
    return stream(async () => {
      const { references, photosFirst } = signed
        ? { references: [signed], photosFirst: true }
        : await referencesFor(
            origin,
            persona,
            await screenReferences(decodeReferences(raw["references"]), "photo", raw["walletId"]),
            null,
          );
      const r = await makePhoto(
        profileShot(kind, persona),
        references,
        "medium",
        undefined,
        [],
        persona,
        undefined,
        photosFirst,
      );
      if (!r.bytes) {
        await giveBack(key, "photo");
        throw new Error("No profile photo came out");
      }
      return { type: "photo", kind, image: toBase64(r.bytes) };
    });
  }

  if (action === "hello") {
    const key = await take(request, raw["walletId"], "hello");
    if (!key) return json(429, { error: LIMIT_MESSAGE });
    try {
      const r = await chatJSON<{ script?: string }>(HELLO_PROMPT, describe(persona));
      const transcript =
        undash(cleanText(r.script, 300)) ||
        `Hi, I'm ${persona.name}. I've got a feeling we'd get along. Swipe right and come say hi.`;
      const audio = await herVoice(
        transcript,
        `Speak as ${persona.name}, a ${personaAge(persona)}-year-old woman leaving a short, flirty hello: warm, smiling, playful, natural pauses.`,
        parseVoice(raw["voice"]),
        {
          clientIp:
            request.headers.get("cf-connecting-ip") ??
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
            "unknown",
        },
      );
      return json(200, { base64: toBase64(audio), mime: "audio/mpeg", transcript });
    } catch (err) {
      console.error(err);
      await giveBack(key, "hello");
      if (isOutOfCredits(String(err))) return json(503, { error: OUT_OF_CREDITS });
      return json(502, { error: "Her voice note won't play right now." });
    }
  }

  return json(400, { error: "Unknown action" });
}
