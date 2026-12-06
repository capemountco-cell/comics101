// Locked photos: when someone without enough coins asks for a photo, the photo is still made,
// but the browser only gets a tiny, heavily pixelated preview of it plus the real photo
// encrypted with a key only the server holds. Paying the photo's coins at /api/photo-unlock
// decrypts it. Nothing is stored: the encrypted photo lives on the person's device.
// Refused photos never get here (there is no photo to lock), so nobody pays for nothing.
import { decode } from "jpeg-js";

import { isWalletId } from "@/lib/coins";

import { env } from "./openai";
import { toBase64 } from "./photos";
import { coinsEnabled, needCoinsResponse, refund, spend } from "./wallet";

/** The preview's size in pixels: enough for colours and a silhouette, nothing more. */
export const PREVIEW_W = 9;
export const PREVIEW_H = 14;

export type LockedPhoto = {
  /** RGB pixels, w × h, base64. Empty if the photo couldn't be decoded. */
  preview: string;
  w: number;
  h: number;
  /** The sharp photo, encrypted (base64 of iv + AES-GCM ciphertext). */
  token: string;
  cost: number;
};

let keyCache: { secret: string; key: Promise<CryptoKey> } | null = null;

/** AES key derived from the wallet service key, so no extra secret is needed. */
function lockKey(): Promise<CryptoKey> {
  const secret = env("PHOTO_LOCK_SECRET") || env("WALLET_DB_SERVICE_KEY");
  if (!secret) throw new Error("No secret to lock photos with.");
  if (keyCache?.secret === secret) return keyCache.key;
  const enc = new TextEncoder();
  const key = crypto.subtle
    .importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"])
    .then((base) =>
      crypto.subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: enc.encode("omegle-photo-lock"),
          info: enc.encode("v1"),
        },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      ),
    );
  keyCache = { secret, key };
  return key;
}

/** Ties a token to one wallet and price, so it can't be passed around or repriced. */
const aad = (walletId: string, cost: number) => new TextEncoder().encode(`${walletId}:${cost}`);

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Averages the photo down to PREVIEW_W × PREVIEW_H RGB pixels. */
export function pixelate(jpeg: Uint8Array): Uint8Array | null {
  try {
    const img = decode(jpeg, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 64 });
    const out = new Uint8Array(PREVIEW_W * PREVIEW_H * 3);
    for (let py = 0; py < PREVIEW_H; py++) {
      for (let px = 0; px < PREVIEW_W; px++) {
        const x0 = Math.floor((px * img.width) / PREVIEW_W);
        const x1 = Math.floor(((px + 1) * img.width) / PREVIEW_W);
        const y0 = Math.floor((py * img.height) / PREVIEW_H);
        const y1 = Math.floor(((py + 1) * img.height) / PREVIEW_H);
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        // Every 4th pixel each way is plenty for an average and keeps this quick.
        for (let y = y0; y < y1; y += 4) {
          for (let x = x0; x < x1; x += 4) {
            const i = (y * img.width + x) * 3;
            r += img.data[i]!;
            g += img.data[i + 1]!;
            b += img.data[i + 2]!;
            n++;
          }
        }
        const o = (py * PREVIEW_W + px) * 3;
        out[o] = n ? Math.round(r / n) : 0;
        out[o + 1] = n ? Math.round(g / n) : 0;
        out[o + 2] = n ? Math.round(b / n) : 0;
      }
    }
    return out;
  } catch (err) {
    console.warn("Couldn't make a photo preview", err);
    return null;
  }
}

export async function lockPhoto(
  bytes: Uint8Array,
  walletId: string,
  cost: number,
): Promise<LockedPhoto> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(walletId, cost) },
      await lockKey(),
      bytes as Uint8Array<ArrayBuffer>,
    ),
  );
  const token = new Uint8Array(iv.length + sealed.length);
  token.set(iv);
  token.set(sealed, iv.length);
  const pixels = pixelate(bytes);
  return {
    preview: pixels ? toBase64(pixels) : "",
    w: PREVIEW_W,
    h: PREVIEW_H,
    token: toBase64(token),
    cost,
  };
}

/** Returns the sharp photo, or null if the token is damaged or for another wallet or price. */
export async function openLockedPhoto(
  token: string,
  walletId: string,
  cost: number,
): Promise<Uint8Array | null> {
  try {
    const raw = fromBase64(token);
    if (raw.length < 13) return null;
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: raw.subarray(0, 12), additionalData: aad(walletId, cost) },
      await lockKey(),
      raw.subarray(12),
    );
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}

/** Locked photos only make sense when coins are charged. */
export const photoLockEnabled = () => coinsEnabled();

/** Biggest token accepted (a 1024×1536 JPEG is well under this). */
const MAX_TOKEN_CHARS = 8_000_000;

/**
 * POST /api/photo-unlock {walletId, token, cost}: charges the photo's coins and returns it.
 * The cost is sealed into the token, so it can't be lowered, and a later price change doesn't
 * change what an already-sent photo costs.
 */
export async function handlePhotoUnlock(request: Request): Promise<Response> {
  if (!photoLockEnabled())
    return Response.json({ error: "Payments aren't set up yet." }, { status: 503 });
  let body: { walletId?: unknown; token?: unknown; cost?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { walletId, token, cost } = body;
  if (
    !isWalletId(walletId) ||
    typeof token !== "string" ||
    token.length > MAX_TOKEN_CHARS ||
    typeof cost !== "number" ||
    !Number.isInteger(cost) ||
    cost <= 0
  )
    return Response.json({ error: "Unknown photo." }, { status: 400 });
  // Check the token before charging, so a damaged one never costs anything.
  const bytes = await openLockedPhoto(token, walletId, cost);
  if (!bytes) return Response.json({ error: "This photo can't be unlocked." }, { status: 400 });
  const charge = await spend(walletId, cost);
  if (!charge.ok) return needCoinsResponse(cost, charge.balance);
  try {
    return Response.json({ base64: toBase64(bytes), mime: "image/jpeg", balance: charge.balance });
  } catch (err) {
    await refund(walletId, cost);
    throw err;
  }
}
