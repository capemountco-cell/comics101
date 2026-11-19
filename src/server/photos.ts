// Turns a photo request into an image, trying progressively safer options until one works.
import { character } from "@/lib/character";
import {
  PHOTO_REFUSED_LINES,
  buildImagePrompt,
  type PhotoRequest,
  type Turn,
} from "@/lib/companion";

import { chatJSON, models, requestImage, type ImageRequest } from "./openai";

export type Attempt = {
  step: string;
  ok: boolean;
  status?: number;
  refused?: boolean;
  error?: string;
  ms: number;
};

// Her reference photos, fetched once per server instance from the app's own public files.
let referenceCache: Promise<Blob[]> | null = null;

export function loadReferences(origin: string): Promise<Blob[]> {
  referenceCache ??= Promise.all(
    character.referencePhotos.map(async (path) => {
      const res = await fetch(new URL(path, origin));
      if (!res.ok) throw new Error(`Reference photo ${path} returned ${res.status}`);
      return res.blob();
    }),
  ).catch((err) => {
    console.warn("Couldn't load reference photos; using the written description only.", err);
    referenceCache = null;
    return [];
  });
  return referenceCache;
}

/**
 * Tries, in order, stopping at the first image:
 * 1. her reference photos + the full prompt (best likeness)
 * 2. the full prompt from her written description
 * 3. a toned-down outfit and scene
 * 4. the same toned-down prompt on the fallback model
 */
export async function makePhoto(
  req: PhotoRequest,
  references: Blob[],
  quality: ImageRequest["quality"] = "medium",
): Promise<{ bytes: Uint8Array | null; attempts: Attempt[] }> {
  const steps: (ImageRequest & { step: string })[] = [];
  const model = models.image();
  if (references.length) {
    steps.push({
      step: "reference photos",
      model,
      quality,
      references,
      prompt: buildImagePrompt(req, { withReference: true }),
    });
  }
  steps.push({ step: "description", model, quality, prompt: buildImagePrompt(req) });
  steps.push({ step: "toned-down", model, quality, prompt: buildImagePrompt(req, { soft: true }) });
  const fallback = models.imageFallback();
  if (fallback && fallback !== model) {
    steps.push({
      step: `fallback model (${fallback})`,
      model: fallback,
      prompt: buildImagePrompt(req, { soft: true }),
    });
  }

  const attempts: Attempt[] = [];
  for (const { step, ...request } of steps) {
    const started = Date.now();
    const result = await requestImage(request);
    const ms = Date.now() - started;
    if (result.ok) {
      attempts.push({ step, ok: true, ms });
      return { bytes: result.bytes, attempts };
    }
    attempts.push({
      step,
      ok: false,
      status: result.status,
      refused: result.refused,
      error: result.message,
      ms,
    });
    console.warn(`Photo attempt "${step}" failed (${result.status}): ${result.message}`);
    // A bad key or missing access fails every step the same way: stop early.
    if (result.status === 401 || result.status === 429) break;
  }
  return { bytes: null, attempts };
}

/** One-line summary of why every attempt failed, for logs and the browser console. */
export function failureReason(attempts: Attempt[]): string {
  return attempts
    .map(
      (a) => `${a.step}: ${a.refused ? "refused" : `error ${a.status ?? "?"}`} – ${a.error ?? ""}`,
    )
    .join(" | ")
    .slice(0, 600);
}

/** A fresh in-character line for when no photo could be made, never one she just used. */
export async function failureLine(history: Turn[]): Promise<string> {
  const recent = history
    .filter((t) => t.role === "assistant")
    .slice(-12)
    .map((t) => t.content);
  try {
    const { text } = await chatJSON<{ text?: string }>(
      `You write one text message as ${character.name}, a flirty, casual 27-year-old, lowercase, max 20 words, at most one emoji.
She just tried to send the user a photo but it wouldn't send (bad signal, camera glitch, app being weird – vary it). Offer to try again or a different shot.
It must be clearly different in wording from every message listed by the user. Return JSON: {"text": "..."}`,
      recent.join("\n") || "(none)",
    );
    if (text && !recent.includes(text.trim())) return text.trim();
  } catch {
    // fall through to the canned lines
  }
  const unused = PHOTO_REFUSED_LINES.filter((l) => !recent.includes(l));
  const pool = unused.length ? unused : PHOTO_REFUSED_LINES;
  return pool[Math.floor(Math.random() * pool.length)]!;
}
