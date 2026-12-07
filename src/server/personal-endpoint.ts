// POST /api/personal: a personal order. She holds up a handwritten note with the customer's
// name in a scene they picked, and for the full tier records a voice note that says their name
// and their message. No customer photos are used: only her own reference portraits.
// Paid up front in coins; refunded in full if the photo fails, and the voice part if only that fails.
import { parsePersona, personaAppearance, type Persona } from "@/lib/persona";
import { parseVoice } from "@/lib/voices";
import { type ChatEvent, isOutOfCredits, OUT_OF_CREDITS, undash } from "@/lib/companion";
import { COIN_PRICES } from "@/lib/coins";
import {
  CUSTOM_SCENE_MAX,
  MESSAGE_MAX,
  cleanName,
  cleanText,
  noteText,
  personalCost,
  personalPhotoRequest,
  personalTextAllowed,
  type PersonalTier,
} from "@/lib/personal";

import { herVoice } from "./her-voice";
import { chatJSON, moderateText } from "./openai";
import { screenReferences } from "./moderation";
import { decodeReferences, makePhoto, referencesFor, toBase64 } from "./photos";
import { coinsEnabled, refund, spend } from "./wallet";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 4;
const hits = new Map<string, number[]>();

/** Moderation categories that block an order. Flirty text is fine: she rewrites it non-explicitly. */
const BLOCKING = /^(sexual\/minors|hate|harassment|violence|self-harm|illicit)/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export type PersonalOrder = {
  tier: PersonalTier;
  name: string;
  sceneId: string;
  customScene: string;
  message: string;
  persona: Persona;
  /** Her voice (a Discover match's own); her default when unset. */
  voice?: string | undefined;
  references: Blob[] | null;
  anchor: Blob | null;
  walletId: unknown;
};

/** Validates an order. Returns an error message for the customer instead when it can't be made. */
export function parseOrder(body: unknown): PersonalOrder | string {
  if (!body || typeof body !== "object") return "Invalid order.";
  const b = body as Record<string, unknown>;
  const tier: PersonalTier = b["tier"] === "full" ? "full" : "quick";
  const name = cleanName(b["name"]);
  if (!name) return "Enter the name for her note (letters only, up to 20).";
  const sceneId = typeof b["sceneId"] === "string" ? b["sceneId"] : "";
  const customScene = cleanText(b["customScene"], CUSTOM_SCENE_MAX);
  const message = tier === "full" ? cleanText(b["message"], MESSAGE_MAX) : "";
  if (!personalTextAllowed(name, customScene, message))
    return "That order can't be made. Try different words.";
  if (!personalPhotoRequest(sceneId, customScene)) return "Pick a scene.";
  return {
    tier,
    name,
    sceneId,
    customScene,
    message,
    persona: parsePersona(b["persona"]),
    voice: parseVoice(b["voice"]),
    references: decodeReferences(b["references"]),
    anchor: decodeReferences([b["anchor"]])?.[0] ?? null,
    walletId: b["walletId"],
  };
}

/** What she says in the voice note: their name plus their message, in her own words. */
export async function voiceScript(order: PersonalOrder, sceneLabel: string): Promise<string> {
  const her = order.persona.name || "Elena";
  const result = await chatJSON<{ script?: string }>(
    `You write the words of a short voice note that ${her}, a warm, flirty woman in her late twenties, records for a fan. Rules: start with their name; keep it under 45 words; sound natural and spoken, like a real voice message; convey the message they asked for in her own words, affectionate and playful but never sexually explicit; if they gave no message, send a sweet, personal hello that mentions where she is. Use normal punctuation (commas, full stops, question marks) so it reads naturally aloud. No emojis, no stage directions, no dashes. Reply as JSON: {"script": "..."}.`,
    `Their name: ${order.name}\nWhere she is: ${sceneLabel}\nTheir message for her to say: ${order.message || "(none)"}`,
  );
  let script = undash(cleanText(result.script, 400));
  if (!script) script = `Hey ${order.name}, I made this one just for you. Thinking of you.`;
  if (!script.toLowerCase().includes(order.name.toLowerCase()))
    script = `Hey ${order.name}, ${script}`;
  return script;
}

async function makeVoice(order: PersonalOrder, sceneLabel: string) {
  const transcript = await voiceScript(order, sceneLabel);
  const looks = personaAppearance(order.persona);
  const bytes = await herVoice(
    transcript,
    `Speak as ${order.persona.name || "Elena"} (${looks.split(",")[0]}), recording an intimate voice note on her phone for someone she adores: warm, soft, playful and smiling, unhurried, a little breathy, natural pauses. Pronounce the name "${order.name}" clearly.`,
    order.voice,
  );
  return { transcript, bytes };
}

export async function handlePersonal(request: Request): Promise<Response> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return json(429, { error: "Slow down a little." });
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const order = parseOrder(raw);
  if (typeof order === "string") return json(400, { error: order });
  // Uploaded reference photos that fail moderation are never used.
  order.references = await screenReferences(order.references, "personal", order.walletId);
  order.anchor =
    (
      await screenReferences(order.anchor ? [order.anchor] : null, "personal", order.walletId)
    )?.[0] ?? null;

  // Customer-written words are checked before anything is charged or generated.
  try {
    const flagged = (
      await moderateText([order.name, order.customScene, order.message].filter(Boolean).join("\n"))
    ).filter((c) => BLOCKING.test(c));
    if (flagged.length) {
      console.warn(`Personal order refused by moderation: ${flagged.join(", ")}`);
      return json(400, { error: "That order can't be made. Try different words." });
    }
  } catch (err) {
    console.error(err);
    if (isOutOfCredits(String(err))) return json(503, { error: OUT_OF_CREDITS });
    return json(502, { error: "Orders are unavailable right now. Try again shortly." });
  }

  const cost = personalCost(order.tier);
  const photoReq = personalPhotoRequest(order.sceneId, order.customScene)!;
  const sceneLabel = photoReq.scene;
  const origin = new URL(request.url).origin;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const send = (e: ChatEvent) => write(`data: ${JSON.stringify(e)}\n\n`);
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      let paid: string | null = null;
      let owed = 0; // coins to give back when finished
      let photoSent = false;
      try {
        if (coinsEnabled()) {
          try {
            const c = await spend(order.walletId, cost);
            if (!c.ok) {
              send({ type: "need_coins", cost, balance: c.balance });
              send({ type: "done" });
              return;
            }
            paid = order.walletId as string;
          } catch (err) {
            console.error(err); // the wallet being down shouldn't block the order
          }
        }

        // The voice note is made while the photo renders.
        const voice =
          order.tier === "full"
            ? makeVoice(order, sceneLabel).catch((err: unknown) => {
                console.error(err);
                return null;
              })
            : Promise.resolve(null);

        const { references, photosFirst } = await referencesFor(
          origin,
          order.persona,
          order.references,
          order.anchor,
        );
        const { bytes, sentAs } = await makePhoto(
          photoReq,
          references,
          "medium",
          (attempt, expectMs) => send({ type: "photo_progress", attempt, expectMs }),
          [],
          order.persona,
          noteText(order.name),
          photosFirst,
        );
        if (!bytes) {
          owed = cost;
          send({
            type: "photo_failed",
            text: "",
            reason: "personal photo refused",
            notice: "Her personal photo didn't come out. Your coins are back; try another scene.",
          });
          send({ type: "done" });
          return;
        }
        const caption = `[photo: ${sentAs.framing}, ${sentAs.outfit}, ${sentAs.scene}, holding a handwritten note that says "${noteText(order.name)}"]`;
        send({ type: "photo", base64: toBase64(bytes), mime: "image/jpeg", caption });
        photoSent = true;

        const v = await voice;
        if (v) {
          send({
            type: "voice",
            base64: toBase64(v.bytes),
            mime: "audio/mpeg",
            transcript: v.transcript,
          });
        } else if (order.tier === "full") {
          owed = COIN_PRICES.personalFull - COIN_PRICES.personalQuick;
          send({
            type: "photo_note",
            text: `My voice is being shy right now, so I gave you back the coins for the voice note. The photo's all yours though 😘`,
          });
        }
        send({ type: "done" });
      } catch (err) {
        console.error(err);
        if (!photoSent) {
          owed = cost;
          send({ type: "error", message: "Your order didn't go through. Your coins are back." });
        }
      } finally {
        if (paid && owed) await refund(paid, owed);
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
