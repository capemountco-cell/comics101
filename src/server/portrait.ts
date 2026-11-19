// POST /api/portrait: creates two head-to-chest reference portraits for her customized look.
// Starts from her current reference photos (so small changes keep her face), falling back to a
// fresh portrait from the description. The browser stores the result and sends it as the
// references for every later photo.
import { character } from "@/lib/character";
import { parsePersona, personaAge, personaAppearance, type Persona } from "@/lib/persona";

import { models, requestImage, type ImageRequest } from "./openai";
import { decodeReferences, loadReferences, toBase64 } from "./photos";

const SHOTS = [
  "a head-to-chest selfie at a sunny café terrace, wearing a fitted low-cut tank top, natural confident smile, looking straight at the camera",
  "a head-to-chest photo at home by a bright window, wearing a soft knit top with a low V-neck, relaxed smile, looking at the camera",
];

const WINDOW_MS = 10 * 60_000;
const MAX_CALLS = 4;
const calls = new Map<string, number[]>();

function portraitPrompt(p: Persona, shot: string, fromReferences: boolean): string {
  const look = personaAppearance(p);
  return [
    fromReferences
      ? `A new photo of the woman in the reference photos, changed wherever needed so she matches this description exactly (ethnicity, age, hair, eyes and body follow the description, not the references): ${look}.`
      : `A photo of an adult woman: ${look}.`,
    `She is clearly an adult, ${personaAge(p)} years old.`,
    `The shot: ${shot}. Her face is clearly visible and in sharp focus.`,
    `Style: ${character.photoStyle}. Non-explicit. No text, no watermark, no other people.`,
  ].join(" ");
}

async function onePortrait(
  p: Persona,
  shot: string,
  references: Blob[],
): Promise<Uint8Array | null> {
  const tries: ImageRequest[] = [];
  if (references.length) {
    tries.push({
      model: models.image(),
      quality: "medium",
      references,
      prompt: portraitPrompt(p, shot, true),
    });
  }
  tries.push({ model: models.image(), quality: "medium", prompt: portraitPrompt(p, shot, false) });
  const second = models.imageFallback();
  if (second)
    tries.push({ model: second, quality: "medium", prompt: portraitPrompt(p, shot, false) });
  for (const t of tries) {
    const r = await requestImage(t);
    if (r.ok) return r.bytes;
    console.warn(`Portrait attempt failed (${r.status}): ${r.message}`);
  }
  return null;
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

  let raw: { persona?: unknown; references?: unknown };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const persona = parsePersona(raw.persona);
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
        const images = (await Promise.all(SHOTS.map((s) => onePortrait(persona, s, references))))
          .filter((b): b is Uint8Array => b !== null)
          .map(toBase64);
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
