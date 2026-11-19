// POST /api/portrait: creates two head-to-chest reference portraits for her customized look.
// Starts from her current reference photos (so small changes keep her face); a new ethnicity
// starts from a fresh portrait instead, since editing keeps the old face. The browser stores
// the result and sends it as the references for every later photo.
import { character } from "@/lib/character";
import { parsePersona, personaAge, personaAppearance, type Persona } from "@/lib/persona";

import { models, requestImage, type ImageRequest } from "./openai";
import { decodeReferences, loadReferences, toBase64 } from "./photos";

const SHOTS: [string, string] = [
  "a head-to-chest selfie at a sunny café terrace, wearing a fitted low-cut tank top, natural confident smile, looking straight at the camera",
  "a head-to-chest photo at home by a bright window, wearing a soft knit top with a low V-neck, relaxed smile, looking at the camera",
];

const WINDOW_MS = 10 * 60_000;
const MAX_CALLS = 4;
const calls = new Map<string, number[]>();

type Start = "fresh" | "change" | "same";

function portraitPrompt(p: Persona, shot: string, start: Start): string {
  const look = personaAppearance(p);
  const lead = {
    // A brand-new woman from the description alone.
    fresh: `A photo of an adult woman: ${look}.`,
    // Her current photos with small changes (hair, eyes, body).
    change: `A new photo of the woman in the reference photos, changed wherever needed so she matches this description exactly (skin tone, age, hair, eyes and body follow the description, not the references): ${look}.`,
    // The second portrait of a new look: the same woman as the first.
    same: `A new photo of the same woman as in the reference photo: same face, same features, same skin tone, same hair. She looks like this: ${look}.`,
  }[start];
  return [
    lead,
    `She is clearly an adult, ${personaAge(p)} years old.`,
    `The shot: ${shot}. Her face is clearly visible and in sharp focus.`,
    `Style: ${character.photoStyle}. Non-explicit. No text, no watermark, no other people.`,
  ].join(" ");
}

async function onePortrait(
  p: Persona,
  shot: string,
  references: Blob[],
  start: Start,
): Promise<Uint8Array | null> {
  const tries: ImageRequest[] = [];
  if (references.length && start !== "fresh") {
    tries.push({
      model: models.image(),
      quality: "medium",
      references,
      prompt: portraitPrompt(p, shot, start),
    });
  }
  tries.push({
    model: models.image(),
    quality: "medium",
    prompt: portraitPrompt(p, shot, "fresh"),
  });
  const second = models.imageFallback();
  if (second)
    tries.push({ model: second, quality: "medium", prompt: portraitPrompt(p, shot, "fresh") });
  for (const t of tries) {
    const r = await requestImage(t);
    if (r.ok) return r.bytes;
    console.warn(`Portrait attempt failed (${r.status}): ${r.message}`);
  }
  return null;
}

/**
 * Two portraits of her look. A new ethnicity can't be edited out of her old face, so then the
 * first portrait starts fresh from the description and the second copies the first; otherwise
 * both start from her current photos.
 */
async function makePortraits(
  persona: Persona,
  references: Blob[],
  fresh: boolean,
): Promise<Uint8Array[]> {
  if (!fresh) {
    const both = await Promise.all(SHOTS.map((s) => onePortrait(persona, s, references, "change")));
    return both.filter((b): b is Uint8Array => b !== null);
  }
  const first = await onePortrait(persona, SHOTS[0], [], "fresh");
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

  let raw: { persona?: unknown; references?: unknown; basePersona?: unknown };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const persona = parsePersona(raw.persona);
  // The look her current photos show; a different ethnicity means starting from a new face.
  const fresh = parsePersona(raw.basePersona).ethnicity !== persona.ethnicity;
  const origin = new URL(request.url).origin;
  // Start from her current portraits if she has custom ones, else from the default photos.
  const references =
    decodeReferences(raw.references) ?? (await loadReferences(origin).catch(() => []));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      try {
        const images = (await makePortraits(persona, references, fresh)).map(toBase64);
        write(
          `data: ${JSON.stringify(
            images.length
              ? { type: "portraits", images }
              : { type: "error", message: "Couldn't create her new look. Try again." },
          )}\n\n`,
        );
      } catch (err) {
        console.error(err);
        write(
          `data: ${JSON.stringify({ type: "error", message: "Couldn't create her new look. Try again." })}\n\n`,
        );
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
