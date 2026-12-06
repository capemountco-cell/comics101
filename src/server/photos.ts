// Turns a photo request into an image, trying progressively safer options until one works.
import { character } from "@/lib/character";
import {
  PHOTO_REFUSED_LINES,
  buildImagePrompt,
  compositionRisk,
  photoRequestAllowed,
  findProp,
  isOutOfCredits,
  OUT_OF_CREDITS,
  lighterLingerie,
  pickFaceless,
  pickLook,
  recentPhotoCaptions,
  type PhotoRequest,
  type Turn,
  undash,
} from "@/lib/companion";

import { chatJSON, models, requestImage, type ImageRequest } from "./openai";
import type { ChatEvent } from "@/lib/companion";
import { DEFAULT_PERSONA, type Persona } from "@/lib/persona";

import { lockPhoto } from "./photo-lock";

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
 * Asks the chat model to rewrite a refused photo request into the flirtiest version an image
 * safety filter is likely to accept, keeping the costume theme and setting where possible.
 */
export async function rewriteForSafety(
  req: PhotoRequest,
  avoid: string[] = [],
  /** What it contains that the filter refuses (from compositionRisk). */
  reasons: string[] = [],
): Promise<PhotoRequest | null> {
  const colour = REWRITE_COLOURS[Math.floor(Math.random() * REWRITE_COLOURS.length)]!;
  try {
    const r = await chatJSON<Partial<PhotoRequest>>(
      `An image safety filter rejected this photo request of an adult woman${reasons.length ? ` because of: ${reasons.join(", ")}. Remove every one of those` : ""}. Rewrite it so it will be accepted while staying as flirty and close to the original as possible.
Keep: low necklines and cleavage, lace, fitted tops, short skirts, the costume or dress-up theme (as a tasteful costume dress or outfit), the mood, and the setting unless it is a bed, bath or shower (then pick a specific, different spot: kitchen counter, balcony, hallway mirror, window seat, café, rooftop bar).
If the request is a costume or inspired by a character, keep that look's signature colours (for example an orange sweater and red skirt for a cartoon detective) so it is instantly recognisable. Otherwise make the outfit's main colour ${colour}, and don't default to black.
${avoid.length ? `It must look clearly different from her recent photos: ${avoid.join("; ")}.` : ""}
Remove: lingerie-only outfits (swap for a lace camisole or low-cut top with a skirt), garter belts and stockings, thongs, anything sheer or see-through, underboob or sideboob, pulling at clothing, low camera angles, all-fours or bent-over poses, suggestive poses on beds, any sexual act or anything that mimics one (replace it with a flirty, confident pose, but keep any props from the request in the photo, used innocently and playfully, e.g. holding a banana with a teasing smile or taking a cheeky bite), and named characters from films, shows or games (replace with an original costume inspired by their colours and vibe, without naming them).
Return JSON with the same keys: {"scene": "...", "outfit": "...", "pose": "...", "framing": "selfie" | "mirror selfie" | "photo taken by a friend", "mood": "..."}`,
      JSON.stringify(req),
    );
    const out: PhotoRequest = {
      scene: String(r.scene || req.scene).slice(0, 300),
      outfit: String(r.outfit || "").slice(0, 300),
      pose: String(r.pose || req.pose).slice(0, 300),
      framing: ["selfie", "mirror selfie", "photo taken by a friend"].includes(String(r.framing))
        ? (r.framing as PhotoRequest["framing"])
        : req.framing,
      mood: String(r.mood || req.mood).slice(0, 100),
    };
    return out.outfit && photoRequestAllowed(out) ? out : null;
  } catch {
    return null;
  }
}

const REWRITE_COLOURS = [
  "crimson red",
  "emerald green",
  "cobalt blue",
  "blush pink",
  "cream",
  "crisp white",
  "chocolate brown",
  "baby blue",
  "leopard print",
  "champagne satin",
];

/** Swaps a repeated outfit (and spot) for a clearly different one, keeping the request's theme. */
export async function varyRepeatedPhoto(
  req: PhotoRequest,
  recent: string[],
): Promise<PhotoRequest> {
  const colour = REWRITE_COLOURS[Math.floor(Math.random() * REWRITE_COLOURS.length)]!;
  try {
    const r = await chatJSON<Partial<PhotoRequest>>(
      `This photo request repeats an outfit from her recent photos. Change the outfit to something clearly different (different garment types and colours, main colour ${colour} unless a costume needs its own colours) and move her to a different spot, keeping the request's theme, mood and how revealing it is. Keep a low neckline that shows cleavage.
Recent photos to avoid: ${recent.join("; ")}.
Return JSON with the same keys: {"scene": "...", "outfit": "...", "pose": "...", "framing": "selfie" | "mirror selfie" | "photo taken by a friend", "mood": "..."}`,
      JSON.stringify(req),
    );
    const out: PhotoRequest = {
      scene: String(r.scene || req.scene).slice(0, 300),
      outfit: String(r.outfit || req.outfit).slice(0, 300),
      pose: String(r.pose || req.pose).slice(0, 300),
      framing: ["selfie", "mirror selfie", "photo taken by a friend"].includes(String(r.framing))
        ? (r.framing as PhotoRequest["framing"])
        : req.framing,
      mood: String(r.mood || req.mood).slice(0, 100),
    };
    return photoRequestAllowed(out) ? out : req;
  } catch {
    return req;
  }
}

const LINGERIE_POSES = [
  "standing by the mirror, one hand on her hip",
  "standing with her weight on one leg, free hand resting on her waist",
  "standing side-on to the mirror, glancing at her reflection",
  "leaning against the doorframe, relaxed",
];

type Step = {
  step: string;
  /** Builds the request and says what the photo will show (for her memory of it). */
  build: () => Promise<{ request: ImageRequest; shows: PhotoRequest } | null>;
};

/** Total time for all attempts; later rounds are skipped once it's used up. */
const TIME_BUDGET_MS = 75_000;

/**
 * Tries in rounds, stopping at the first image (tested against the live API, Nov 2026).
 * Steps in the same round run at the same time to keep the wait short.
 * Round 1: main model + her reference photos + the full prompt (best likeness).
 * Round 2: second model + full prompt (no references; allows some lingerie the main model
 *          refuses) and, in parallel, main model + references with the request rewritten by
 *          the chat model into the flirtiest version the safety filter accepts.
 * Round 3: main model + references with a toned-down outfit, and in parallel the second model
 *          with the toned-down prompt.
 */
export async function makePhoto(
  req: PhotoRequest,
  references: Blob[],
  quality: ImageRequest["quality"] = "medium",
  /** Called as each round starts, with how long it usually takes (for the progress bar). */
  onAttempt?: (attempt: number, expectMs: number) => void,
  /** Her recent photos, so this one looks clearly different. */
  avoid: string[] = [],
  /** Her look from the "Customize her" screen. */
  persona: Persona = DEFAULT_PERSONA,
  /** Words on a handwritten card she holds up (personal photos). */
  note?: string,
  /** The references are the user's own photos: they decide her look over the written settings. */
  photosFirst = false,
): Promise<{ bytes: Uint8Array | null; attempts: Attempt[]; sentAs: PhotoRequest }> {
  // Requests with something no model accepts are rewritten before the first try instead of
  // spending a round on attempts that are always refused.
  const risk = compositionRisk(req);
  if (risk.level === "blocked") {
    const rewritten = await rewriteForSafety(req, avoid, risk.reasons);
    if (rewritten && compositionRisk(rewritten).level !== "blocked") req = rewritten;
  }
  const skipFirstRound = compositionRisk(req).level !== "low";
  const main = models.image();
  const second = models.imageFallback() ?? main;
  const hasRefs = references.length > 0;
  const refs = hasRefs ? { references } : {};
  // One camera angle and light per photo, shared by every attempt.
  const look = pickLook();
  const vary = {
    avoid,
    look,
    persona,
    ...(note ? { note } : {}),
    ...(photosFirst && hasRefs ? { photosFirst: true } : {}),
  };
  // The second model can't take her reference photos, so its photos keep her face out of frame.
  const facelessVary = { ...vary, faceless: pickFaceless() };
  const prop = findProp(`${req.outfit} ${req.pose} ${req.scene}`);
  const softAs: PhotoRequest = {
    ...req,
    outfit: `a fitted V-neck top with jeans or a skirt${prop ? `, holding a ${prop}` : ""}`,
  };

  const rounds: Step[][] = [
    [
      {
        step: `${main} + reference photos`,
        build: async () => ({
          request: {
            model: main,
            quality,
            prompt: buildImagePrompt(req, { withReference: hasRefs, ...vary }),
            ...refs,
          },
          shows: req,
        }),
      },
    ],
    [
      {
        step: `${second}, full prompt`,
        build: async () => ({
          request: { model: second, quality, prompt: buildImagePrompt(req, facelessVary) },
          shows: req,
        }),
      },
      {
        // Lingerie without garters/stockings/see-through pieces, face hidden: what the filter
        // accepts for lingerie (only runs when the outfit had something to remove).
        step: `${second}, lighter lingerie, face hidden`,
        build: async () => {
          const outfit = lighterLingerie(req.outfit);
          if (!outfit) return null;
          // Standing poses and a confident mood: lying or "seductive" poses get refused here.
          const lighter: PhotoRequest = {
            ...req,
            outfit,
            pose: LINGERIE_POSES[Math.floor(Math.random() * LINGERIE_POSES.length)]!,
            mood: "confident",
            scene: req.scene.replace(/\b(?:on|in) (?:the |her |my )?bed\b/gi, "by the mirror"),
          };
          return {
            request: {
              model: second,
              quality,
              prompt: buildImagePrompt(lighter, { ...facelessVary, faceless: pickFaceless() }),
            },
            shows: lighter,
          };
        },
      },
      {
        step: `${main} + reference photos, rewritten to pass the filter`,
        build: async () => {
          const rewritten = await rewriteForSafety(req, avoid);
          if (!rewritten) return null;
          return {
            request: {
              model: main,
              quality,
              prompt: buildImagePrompt(rewritten, { withReference: hasRefs, ...vary }),
              ...refs,
            },
            shows: rewritten,
          };
        },
      },
    ],
    [
      {
        step: `${main} + reference photos, toned-down`,
        build: async () => ({
          request: {
            model: main,
            quality,
            prompt: buildImagePrompt(req, { soft: true, withReference: hasRefs, ...vary }),
            ...refs,
          },
          shows: softAs,
        }),
      },
      {
        step: `${second}, toned-down`,
        build: async () => ({
          request: {
            model: second,
            quality,
            prompt: buildImagePrompt(req, { soft: true, ...facelessVary }),
          },
          shows: softAs,
        }),
      },
    ],
  ];

  // Underwear, swimwear, rear-facing or lying poses were never accepted with her reference
  // photos (composition audit, Dec 2026): start at round 2 for those.
  if (skipFirstRound) rounds.shift();

  // Her own photos (custom look or a pinned favourite): a photo made from them beats a closer
  // match to the request made without them, which only has the written settings to go on and
  // drifts from how she looks. So in each round the steps that use them win first.
  if (photosFirst && hasRefs) {
    for (const round of rounds) {
      round.sort(
        (a, b) => Number(!a.step.includes("reference")) - Number(!b.step.includes("reference")),
      );
    }
  }

  const attempts: Attempt[] = [];
  const began = Date.now();
  let roundNo = 0;
  for (const round of rounds) {
    roundNo++;
    // Out of time: skip straight to the last (most reliable) round.
    if (roundNo < rounds.length && roundNo > 1 && Date.now() - began > TIME_BUDGET_MS) continue;
    onAttempt?.(roundNo, Math.max(...round.map((s) => expectedMs(s.step, main))));

    const tries = round.map(async ({ step, build }) => {
      const started = Date.now();
      const built = await build();
      if (!built) {
        attempts.push({
          step,
          ok: false,
          error: "skipped (could not prepare)",
          ms: Date.now() - started,
        });
        throw new Error("skipped");
      }
      const result = await requestImage(built.request);
      const ms = Date.now() - started;
      if (result.ok) {
        attempts.push({ step, ok: true, ms });
        return { bytes: result.bytes, shows: built.shows };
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
      throw Object.assign(new Error(result.message), { status: result.status });
    });

    // Every attempt in the round finishes; the earliest-listed success wins, so the photo
    // closest to the request (full outfit, then face-hidden lingerie, then the rewrite) is used.
    const settled = await Promise.allSettled(tries);
    const winner = settled.find(
      (r): r is PromiseFulfilledResult<{ bytes: Uint8Array; shows: PhotoRequest }> =>
        r.status === "fulfilled",
    );
    if (winner) return { bytes: winner.value.bytes, attempts, sentAs: winner.value.shows };
    // A bad key or rate limit fails every step the same way: stop early.
    const statuses = settled.map((r) =>
      r.status === "rejected" ? (r.reason as { status?: number }).status : undefined,
    );
    if (statuses.some((st) => st === 401 || st === 429)) break;
  }
  return { bytes: null, attempts, sentAs: req };
}

/** A short in-character teaser to send before a photo when she wrote nothing herself. */
export async function photoTeaser(userMessage: string, history: Turn[]): Promise<string> {
  const recent = history
    .filter((t) => t.role === "assistant")
    .slice(-12)
    .map((t) => t.content);
  try {
    const { text } = await chatJSON<{ text?: string }>(
      `You write one text message as ${character.name}, a flirty, confident 27-year-old, lowercase, max 12 words, at most one emoji.
The user just asked her for a photo and she is about to send it. Write the playful line she sends right before the photo (teasing, never describing the photo in detail).
It must be clearly different from every earlier message listed. Return JSON: {"text": "..."}`,
      `User's request: ${userMessage}\n\nEarlier messages from her:\n${recent.join("\n") || "(none)"}`,
    );
    if (text && !recent.includes(text.trim())) return text.trim();
  } catch {
    // fall through
  }
  const lines = [
    "ok ok, give me a sec 😏",
    "hmm fine, just for you",
    "don't say i never spoil you",
    "one sec, finding my good angle",
  ];
  const unused = lines.filter((l) => !recent.includes(l));
  return (unused.length ? unused : lines)[
    Math.floor(Math.random() * (unused.length || lines.length))
  ]!;
}

/**
 * Compares what the user asked for with the photo that was actually made. When they differ (the
 * image filter only allows a toned-down version), returns her cheeky apology to send after the
 * photo; null when the photo matches or the check fails.
 */
export async function photoMismatchLine(
  history: Turn[],
  sent: PhotoRequest,
): Promise<string | null> {
  const ask = [...history].reverse().find((t) => t.role === "user")?.content;
  if (!ask) return null;
  const recent = history
    .filter((t) => t.role === "assistant")
    .slice(-12)
    .map((t) => t.content);
  try {
    const r = await chatJSON<{ matches?: boolean; text?: string }>(
      `You check a photo ${character.name} (a flirty, confident 27-year-old) just sent against what the user asked for.
"matches" is true when the photo shows what they asked: same idea, outfit, props and setting, give or take details. It is false when something they asked for is missing or was swapped for something tamer.
When it is false, write "text": one text message from her, lowercase, max 18 words, at most one emoji: a cheeky, sensual little apology that she couldn't send exactly that, teasing that this one will have to do (or that some things are better left to the imagination). Never describe anything explicit, never mention filters, rules, safety or AI. It must be clearly different from her earlier messages.
Return JSON: {"matches": true|false, "text": "..."}`,
      `User asked: ${ask}\nPhoto sent: ${sent.framing}; wearing ${sent.outfit}; ${sent.pose}; in ${sent.scene}; mood ${sent.mood}\n\nHer earlier messages:\n${recent.join("\n") || "(none)"}`,
    );
    const text = r.text?.trim();
    return r.matches === false && text && !recent.includes(text) ? undash(text) : null;
  } catch {
    return null;
  }
}

/** Typical duration of a step, measured against the live API (Nov 2026). */
function expectedMs(step: string, main: string): number {
  const usesMain = step.startsWith(main);
  const rewrite = step.includes("rewritten") ? 2500 : 0;
  return (usesMain ? 16000 : 25000) + rewrite;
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

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/**
 * Makes the photo for an already-announced request and sends the result (or a fresh
 * in-character line if no photo could be made). Shared by /api/chat and /api/photo.
 */
export async function deliverPhoto(
  req: PhotoRequest | null,
  send: (e: ChatEvent) => void,
  origin: string,
  history: Turn[],
  persona: Persona = DEFAULT_PERSONA,
  /** Her custom reference portraits; when absent, the default ones (only for her default look). */
  customReferences: Blob[] | null = null,
  /** A photo of her the user pinned (her contact photo): sent first, so new photos match it. */
  anchor: Blob | null = null,
  /** Not paid for yet: send it locked (preview + encrypted photo) for this wallet and price. */
  lock: { walletId: string; cost: number } | null = null,
): Promise<string> {
  const fail = async (reason: string) => {
    console.warn(`No photo sent: ${reason}`);
    send({ type: "photo_failed", text: await failureLine(history), reason });
    return `${character.name} tried to send a photo but it didn't work.`;
  };
  if (!req) return fail("The photo request was malformed.");
  if (!photoRequestAllowed(req)) return fail("Blocked: the request hinted at a minor.");

  const { references, photosFirst } = await referencesFor(
    origin,
    persona,
    customReferences,
    anchor,
  );
  const { bytes, attempts, sentAs } = await makePhoto(
    req,
    references,
    "medium",
    (attempt, expectMs) => send({ type: "photo_progress", attempt, expectMs }),
    recentPhotoCaptions(history),
    persona,
    undefined,
    photosFirst,
  );
  if (!bytes) {
    // Out of credits: tell the person what to fix rather than having her blame the camera.
    if (attempts.length && attempts.every((a) => a.ok || isOutOfCredits(a.error ?? ""))) {
      console.warn(`No photo sent: ${failureReason(attempts)}`);
      send({ type: "photo_failed", text: "", reason: "out of credits", notice: OUT_OF_CREDITS });
      return `${character.name} tried to send a photo but it didn't work.`;
    }
    return fail(failureReason(attempts));
  }

  // The caption is saved with the photo so she remembers what she sent.
  const caption = `[photo: ${sentAs.framing}, ${sentAs.outfit}, ${sentAs.scene}]`;
  if (lock) {
    const locked = await lockPhoto(bytes, lock.walletId, lock.cost);
    send({ type: "photo_locked", ...locked, caption });
  } else {
    send({ type: "photo", base64: toBase64(bytes), mime: "image/jpeg", caption });
  }
  const note = await photoMismatchLine(history, sentAs);
  if (note) send({ type: "photo_note", text: note });
  return `${character.name} sent a photo: ${caption}`;
}

/** The most reference photos sent with one request. */
export const MAX_REFERENCES = 4;

/**
 * Her reference photos for one request: a pinned favourite first, then her custom portraits, or
 * the default photos (only for her default look). photosFirst: they are the user's own photos,
 * so they decide how she looks over the written settings.
 */
export async function referencesFor(
  origin: string,
  persona: Persona,
  custom: Blob[] | null,
  anchor: Blob | null,
): Promise<{ references: Blob[]; photosFirst: boolean }> {
  const base = custom ?? (isDefaultLook(persona) ? await loadReferences(origin) : []);
  const references = [...(anchor ? [anchor] : []), ...base].slice(0, MAX_REFERENCES);
  return { references, photosFirst: !!custom || !!anchor || !isDefaultLook(persona) };
}

/** True when her look (not just name or personality) is the default Elena. */
export function isDefaultLook(p: Persona): boolean {
  return (
    [
      "age",
      "ethnicity",
      "eyes",
      "hairStyle",
      "hairColor",
      "body",
      "bust",
      "butt",
      "tattoos",
    ] as const
  ).every((k) => p[k] === DEFAULT_PERSONA[k]);
}

/** Decodes up to MAX_REFERENCES base64 JPEG/PNG reference images sent by the browser. */
export function decodeReferences(raw: unknown): Blob[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: Blob[] = [];
  for (const item of raw.slice(0, MAX_REFERENCES)) {
    if (typeof item !== "string" || item.length > 2_000_000) continue;
    try {
      const bin = atob(item.replace(/^data:image\/[a-z]+;base64,/, ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      out.push(new Blob([bytes], { type: "image/jpeg" }));
    } catch {
      // skip bad image
    }
  }
  return out.length ? out : null;
}
