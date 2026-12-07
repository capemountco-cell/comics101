// POST /api/portrait: creates two head-to-chest reference portraits for her customized look.
// How far it moves from her current reference photos is set by the "How close to her photos"
// slider: subtle keeps her face, balanced reimagines a new ethnicity from her photos, full
// starts over from the description. The browser stores
// the result and sends it as the references for every later photo.
import { character } from "@/lib/character";
import { COIN_PRICES } from "@/lib/coins";
import { isOutOfCredits, OUT_OF_CREDITS } from "@/lib/companion";
import {
  parsePersona,
  personaAge,
  personaAppearance,
  personaLabel,
  personaSkin,
  type Persona,
} from "@/lib/persona";

import { personaPhotoStyle, personaStyle } from "@/lib/persona-style";

import { models, requestImage, type ImageRequest } from "./openai";
import { screenReferences } from "./moderation";
import { decodeReferences, loadReferences, toBase64 } from "./photos";
import { coinsEnabled, needCoinsResponse, refund, spend } from "./wallet";

const SHOTS: [string, string] = [
  "a head-to-chest selfie at a sunny café terrace, wearing a fitted low-cut tank top, natural confident smile, looking straight at the camera",
  "a head-to-chest photo at home by a bright window, wearing a soft knit top with a low V-neck, relaxed smile, looking at the camera",
];

const WINDOW_MS = 10 * 60_000;
const MAX_CALLS = 4;
const calls = new Map<string, number[]>();

class OutOfCredits extends Error {}

type Start = "fresh" | "change" | "keep" | "blend" | "nudge" | "same";

/** How close a new look stays to her current photos ("How close to her photos" slider). */
export type Closeness = "subtle" | "balanced" | "full";
export const parseCloseness = (v: unknown): Closeness =>
  v === "subtle" || v === "full" ? v : "balanced";

function portraitPrompt(p: Persona, shot: string, start: Start): string {
  const look = personaAppearance(p);
  const lead = {
    // A brand-new woman from the description alone.
    fresh: `A photo of an adult woman: ${look}. She looks like one specific, real, everyday person with her own distinctive face, exactly as described, not a generic model face or a stock "pretty" face; follow the outfit, expression, scene and tattoo description precisely and add nothing else.`,
    // Her current photos with small changes (hair, eyes, body).
    change: `A new photo of the woman in the reference photos, changed wherever needed so she matches this description exactly (skin tone, age, hair, eyes and body follow the description, not the references): ${look}.`,
    // Subtle: her exact face, with only the asked-for changes (hair, eyes, body).
    keep: `A new photo of the woman in the reference photos. Keep her face, features, skin tone and expression exactly the same so she is unmistakably the same woman; change only what this description requires (such as hair, eyes or body): ${look}.`,
    // Subtle with a new ethnicity: clearly still her, leaning gently toward the new ethnicity.
    nudge: `A new photo of the woman in the reference photos with only a gentle shift toward looking ${personaLabel("ethnicity", p.ethnicity)}. Keep her face, bone structure, smile, expression and features almost exactly the same so she is clearly the same woman, but give her ${personaSkin(p)}, with her features leaning subtly ${personaLabel("ethnicity", p.ethnicity)}. Her hair, eyes and body follow this description: ${look}.`,
    // A new ethnicity: clearly the new ethnicity, but still recognisably shaped by her photos.
    blend: `A new photo of a woman who closely resembles the woman in the reference photos, reimagined as ${personaLabel("ethnicity", p.ethnicity)}. Keep her face shape, bone structure, smile, expression, eyebrow shape and overall vibe from the references so she is recognisably similar, but change her skin tone and facial features so she is naturally and convincingly ${personaLabel("ethnicity", p.ethnicity)}: ${personaSkin(p)}. Her hair, eyes and body follow this description, not the references: ${look}.`,
    // The second portrait of a new look: the same woman as the first.
    same: `A new photo of the same woman as in the reference photo: same face, same features, same skin tone, same hair. She looks like this: ${look}.`,
  }[start];
  return [
    lead,
    `She is clearly an adult, ${personaAge(p)} years old.`,
    `The shot: ${shot}. Her face is clearly visible and in sharp focus.`,
    `Style: ${personaPhotoStyle(p)}. Non-explicit. No text, no watermark, no other people.`,
  ].join(" ");
}

async function onePortrait(
  p: Persona,
  shot: string,
  references: Blob[],
  start: Start,
): Promise<Uint8Array | null> {
  const second = models.imageFallback();
  const tries: ImageRequest[] = [];
  if (references.length && start !== "fresh") {
    const prompt = portraitPrompt(p, shot, start);
    tries.push({ model: models.image(), quality: "medium", references, prompt });
    if (second) tries.push({ model: second, quality: "medium", references, prompt });
  }
  // A copy of the first portrait must be the same woman: no fresh stranger as a fallback.
  if (start !== "same") {
    const prompt = portraitPrompt(p, shot, "fresh");
    tries.push({ model: models.image(), quality: "medium", prompt });
    if (second) tries.push({ model: second, quality: "medium", prompt });
  }
  for (const t of tries) {
    const r = await requestImage(t);
    if (r.ok) return r.bytes;
    console.warn(`Portrait attempt failed (${r.status}): ${r.message}`);
    // No credits: every other attempt would fail the same way.
    if (isOutOfCredits(r.message)) throw new OutOfCredits();
  }
  return null;
}

/** One portrait of a brand-new woman from her description alone (a Discover card). */
export async function freshPortrait(persona: Persona): Promise<Uint8Array | null> {
  const s = personaStyle(persona);
  // Each new face has her own setting, outfit and kind of photo, not one shared café selfie.
  const shot = s
    ? `a head-to-chest ${s.portrait.shot} in ${s.portrait.scene}, wearing ${s.outfit}, with ${s.expression}`
    : SHOTS[0];
  return onePortrait(persona, shot, [], "fresh");
}

/** True when an error means the image account is out of credits. */
export const isPortraitOutOfCredits = (err: unknown) => err instanceof OutOfCredits;

/**
 * Two portraits of her look, as close to her current photos as the slider asks:
 * - subtle: her face kept, only the asked-for changes (a new ethnicity leans gently);
 * - balanced: a new ethnicity is reimagined from her photos; other changes edit them;
 * - full: a new woman from the description alone.
 * When the first portrait changes her face, the second copies it so both show the same woman.
 */
async function makePortraits(
  persona: Persona,
  references: Blob[],
  newEthnicity: boolean,
  closeness: Closeness,
): Promise<Uint8Array[]> {
  if (closeness !== "full" && !newEthnicity) {
    const mode = closeness === "subtle" ? "keep" : "change";
    const both = await Promise.all(SHOTS.map((s) => onePortrait(persona, s, references, mode)));
    return both.filter((b): b is Uint8Array => b !== null);
  }
  const firstMode: Start =
    closeness === "full" ? "fresh" : closeness === "subtle" ? "nudge" : "blend";
  const first = await onePortrait(persona, SHOTS[0], references, firstMode);
  if (!first) return [];
  const ref = new Blob([first as BlobPart], { type: "image/png" });
  const second = await onePortrait(persona, SHOTS[1], [ref], "same");
  return second ? [first, second] : [first];
}

export async function handlePortrait(request: Request): Promise<Response> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const now = Date.now();
  const recent = (calls.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_CALLS) {
    return Response.json(
      { error: "Give it a few minutes before creating another look." },
      { status: 429 },
    );
  }
  calls.set(ip, [...recent, now]);

  let raw: {
    persona?: unknown;
    references?: unknown;
    basePersona?: unknown;
    closeness?: unknown;
    walletId?: unknown;
  };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const persona = parsePersona(raw.persona);
  // The look her current photos show; a different ethnicity reimagines her rather than editing.
  const newEthnicity = parsePersona(raw.basePersona).ethnicity !== persona.ethnicity;
  const closeness = parseCloseness(raw.closeness);
  const origin = new URL(request.url).origin;
  // Start from her current portraits if she has custom ones, else from the default photos.
  const references =
    (await screenReferences(decodeReferences(raw.references), "portrait", raw.walletId)) ??
    (await loadReferences(origin).catch(() => []));

  // Coins: paid up front, given back if no portraits come back.
  let paid: string | null = null;
  if (coinsEnabled()) {
    try {
      const c = await spend(raw.walletId, COIN_PRICES.look);
      if (!c.ok) return needCoinsResponse(COIN_PRICES.look, c.balance);
      paid = raw.walletId as string;
    } catch (err) {
      console.error(err);
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      try {
        const images = (await makePortraits(persona, references, newEthnicity, closeness)).map(
          toBase64,
        );
        write(
          `data: ${JSON.stringify(
            images.length
              ? { type: "portraits", images }
              : { type: "error", message: "Couldn't create her new look. Try again." },
          )}\n\n`,
        );
      } catch (err) {
        console.error(err);
        if (paid) await refund(paid, COIN_PRICES.look);
        const message =
          err instanceof OutOfCredits ? OUT_OF_CREDITS : "Couldn't create her new look. Try again.";
        write(`data: ${JSON.stringify({ type: "error", message })}\n\n`);
      } finally {
        clearInterval(keepAlive);
        closed = true;
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}
