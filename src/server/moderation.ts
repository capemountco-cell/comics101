// Upload moderation: every photo a customer uploads (her reference photos) goes through OpenAI's
// omni-moderation model before it is used. Flagged images are blocked. Every check is logged to
// omegle.upload_moderation in the owner's Supabase project (via public.omegle_log_moderation),
// with the image's hash, categories and scores. The image itself is never stored.
// Server-only: never import this from browser code.
import { env, openaiKey } from "./openai";

const BASE = env("OPENAI_BASE_URL") || "https://api.openai.com/v1";
export const MODERATION_MODEL = "omni-moderation-latest";

export type Verdict = {
  sha256: string;
  flagged: boolean;
  blocked: boolean;
  categories: string[];
  scores: Record<string, number>;
  error?: string;
};

export type ModerationSource = "upload" | "photo" | "portrait" | "personal";

// Same image, same answer: avoids re-checking her references on every photo request.
const cache = new Map<string, Verdict>();
const CACHE_MAX = 2000;

const dbUrl = () => env("WALLET_DB_URL")?.replace(/\/+$/, "");
const dbKey = () => env("WALLET_DB_SERVICE_KEY");

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Sniffs JPEG/PNG/WebP/GIF; the moderation API needs the right data URL type. */
export function sniffMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return "image/gif";
  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50)
    return "image/webp";
  return "image/jpeg";
}

async function callModeration(bytes: Uint8Array, mime: string) {
  const res = await fetch(`${BASE}/moderations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${openaiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODERATION_MODEL,
      input: [{ type: "image_url", image_url: { url: `data:${mime};base64,${toBase64(bytes)}` } }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI moderation failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as {
    results: {
      flagged: boolean;
      categories: Record<string, boolean>;
      category_scores: Record<string, number>;
    }[];
  };
  const r = data.results[0];
  if (!r) throw new Error("OpenAI moderation returned no result");
  return r;
}

async function logVerdict(
  v: Verdict,
  meta: { source: ModerationSource; walletId: unknown; mime: string; size: number },
): Promise<void> {
  const url = dbUrl();
  const key = dbKey();
  if (!url || !key) return;
  const wallet =
    typeof meta.walletId === "string" && /^[0-9a-f-]{36}$/i.test(meta.walletId)
      ? meta.walletId
      : null;
  const res = await fetch(`${url}/rest/v1/rpc/omegle_log_moderation`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      p_wallet: wallet,
      p_source: meta.source,
      p_sha256: v.sha256,
      p_mime: meta.mime,
      p_size: meta.size,
      p_model: MODERATION_MODEL,
      p_flagged: v.flagged,
      p_blocked: v.blocked,
      p_categories: v.categories,
      p_scores: v.scores,
      p_error: v.error ?? null,
    }),
  });
  if (!res.ok) throw new Error(`Moderation log failed (${res.status}): ${await res.text()}`);
}

/**
 * Checks one image. Blocks when OpenAI flags it, and also when the check itself fails
 * (fail closed: an image that couldn't be checked is not used).
 */
export async function moderateImage(
  bytes: Uint8Array,
  meta: { source: ModerationSource; walletId?: unknown },
): Promise<Verdict> {
  const sha256 = await sha256Hex(bytes);
  const hit = cache.get(sha256);
  if (hit) return hit;
  const mime = sniffMime(bytes);
  let v: Verdict;
  try {
    const r = await callModeration(bytes, mime);
    const categories = Object.entries(r.categories)
      .filter(([, on]) => on)
      .map(([k]) => k);
    v = { sha256, flagged: r.flagged, blocked: r.flagged, categories, scores: r.category_scores };
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(sha256, v);
  } catch (err) {
    console.error(err);
    v = {
      sha256,
      flagged: false,
      blocked: true,
      categories: [],
      scores: {},
      error: String(err).slice(0, 500),
    };
  }
  await logVerdict(v, { ...meta, walletId: meta.walletId, mime, size: bytes.length }).catch((err) =>
    console.error(err),
  );
  return v;
}

/** Keeps only the reference photos that pass moderation (null when none are left). */
export async function screenReferences(
  refs: Blob[] | null,
  source: ModerationSource,
  walletId: unknown,
): Promise<Blob[] | null> {
  if (!refs?.length) return refs;
  const verdicts = await Promise.all(
    refs.map(async (b) =>
      moderateImage(new Uint8Array(await b.arrayBuffer()), { source, walletId }),
    ),
  );
  const kept = refs.filter((_, i) => !verdicts[i]?.blocked);
  if (kept.length < refs.length) {
    console.warn(`Dropped ${refs.length - kept.length} reference photo(s) that failed moderation`);
  }
  return kept.length ? kept : null;
}

/** Constant-time check of the dashboard's admin token (MODERATION_ADMIN_TOKEN). */
export function isAdmin(request: Request): boolean {
  const expected = env("MODERATION_ADMIN_TOKEN");
  if (!expected || expected.length < 16) return false;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export type ModerationReport = {
  total: number;
  flagged: number;
  blocked: number;
  errors: number;
  by_category: Record<string, number>;
  by_source: Record<string, number>;
  by_day: { day: string; total: number; flagged: number }[];
  rows: {
    id: number;
    created_at: string;
    wallet_id: string | null;
    source: string;
    sha256: string;
    mime: string | null;
    size_bytes: number | null;
    model: string | null;
    flagged: boolean;
    blocked: boolean;
    categories: string[];
    scores: Record<string, number>;
    error: string | null;
  }[];
};

export async function moderationReport(days: number, limit: number): Promise<ModerationReport> {
  const url = dbUrl();
  const key = dbKey();
  if (!url || !key) throw new Error("WALLET_DB_URL / WALLET_DB_SERVICE_KEY are not set");
  const res = await fetch(`${url}/rest/v1/rpc/omegle_moderation_report`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_days: days, p_limit: limit }),
  });
  if (!res.ok) throw new Error(`Moderation report failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as ModerationReport;
}
