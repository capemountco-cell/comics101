// POST /api/photo: finishes a photo the browser already announced, for when the original chat
// connection dropped (e.g. Safari was closed or backgrounded mid-photo). Stateless like
// /api/chat: the browser sends the photo request and recent history it saved.
import { LIMITS, type ChatEvent, type PhotoRequest, type Turn } from "@/lib/companion";

import { parsePersona, type Persona } from "@/lib/persona";

import { COIN_PRICES, isWalletId, LOCKED_PHOTOS_PER_DAY } from "@/lib/coins";

import { screenReferences } from "./moderation";
import { decodeReferences, deliverPhoto } from "./photos";
import { coinsEnabled, refund, returnLockedPhoto, spend, takeLockedPhoto } from "./wallet";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 6;
const hits = new Map<string, number[]>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function parse(body: unknown): {
  req: PhotoRequest;
  history: Turn[];
  persona: Persona;
  references: Blob[] | null;
  anchor: Blob | null;
  walletId: unknown;
} | null {
  if (!body || typeof body !== "object") return null;
  const b = body as {
    request?: Record<string, unknown>;
    history?: unknown;
    persona?: unknown;
    references?: unknown;
    anchor?: unknown;
    walletId?: unknown;
  };
  const r = b.request;
  if (!r || typeof r !== "object") return null;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const framing = ["selfie", "mirror selfie", "photo taken by a friend"].includes(
    str(r["framing"], 40),
  )
    ? (r["framing"] as PhotoRequest["framing"])
    : "selfie";
  const req: PhotoRequest = {
    scene: str(r["scene"], 300),
    outfit: str(r["outfit"], 300),
    pose: str(r["pose"], 300),
    framing,
    mood: str(r["mood"], 100),
  };
  if (!req.outfit || !req.scene) return null;
  const history = Array.isArray(b.history)
    ? (b.history as unknown[])
        .slice(-LIMITS.history)
        .filter(
          (t): t is Turn =>
            !!t &&
            typeof t === "object" &&
            ((t as Turn).role === "user" || (t as Turn).role === "assistant") &&
            typeof (t as Turn).content === "string",
        )
        .map((t) => ({ role: t.role, content: t.content.slice(0, LIMITS.message) }))
    : [];
  return {
    req,
    history,
    persona: parsePersona(b.persona),
    references: decodeReferences(b.references),
    anchor: decodeReferences([b.anchor])?.[0] ?? null,
    walletId: b.walletId,
  };
}

export async function handlePhoto(request: Request): Promise<Response> {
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
  const parsed = parse(raw);
  if (!parsed) return json(400, { error: "Missing photo request." });
  // Uploaded reference photos that fail moderation are never used.
  parsed.references = await screenReferences(parsed.references, "photo", parsed.walletId);
  parsed.anchor =
    (
      await screenReferences(parsed.anchor ? [parsed.anchor] : null, "photo", parsed.walletId)
    )?.[0] ?? null;

  const origin = new URL(request.url).origin;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      let delivered = false;
      const send = (e: ChatEvent) => {
        if (e.type === "photo" || e.type === "photo_locked") delivered = true;
        write(`data: ${JSON.stringify(e)}\n\n`);
      };
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      // Coins: paid up front, given back if no photo arrives.
      let paid: string | null = null;
      // Not enough coins: the photo is still made, but sent locked (blurred until paid).
      let lock: { walletId: string; cost: number } | null = null;
      try {
        if (coinsEnabled()) {
          try {
            const c = await spend(parsed.walletId, COIN_PRICES.photo);
            if (!c.ok) {
              // One locked photo a day at most: past that, no photo is made until they pay.
              const canLock =
                isWalletId(parsed.walletId) &&
                (await takeLockedPhoto(parsed.walletId, LOCKED_PHOTOS_PER_DAY).catch((err) => {
                  console.error(err);
                  return false;
                }));
              if (!canLock || !isWalletId(parsed.walletId)) {
                send({ type: "need_coins", cost: COIN_PRICES.photo, balance: c.balance });
                send({ type: "done" });
                return;
              }
              lock = { walletId: parsed.walletId, cost: COIN_PRICES.photo };
            } else {
              paid = parsed.walletId as string;
            }
          } catch (err) {
            console.error(err); // the wallet being down shouldn't block the photo
          }
        }
        await deliverPhoto(
          parsed.req,
          send,
          origin,
          parsed.history,
          parsed.persona,
          parsed.references,
          parsed.anchor,
          lock,
        );
        send({ type: "done" });
      } catch (err) {
        console.error(err);
        send({ type: "error", message: "The photo didn't come through. Try again." });
      } finally {
        if (paid && !delivered) await refund(paid, COIN_PRICES.photo);
        if (lock && !delivered) await returnLockedPhoto(lock.walletId);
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
