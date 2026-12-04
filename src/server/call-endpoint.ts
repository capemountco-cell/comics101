// POST /api/call: live voice calls. Forwards to the "omegle-voice" Supabase Edge Function, which
// holds the ElevenLabs key and returns the voice list or a short-lived signed URL for a call.
// Calls are free for now; per-minute coins come later.
import { env } from "./openai";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export async function handleCall(request: Request): Promise<Response> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return json(429, { error: "Slow down a little." });
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();

  const base = env("WALLET_DB_URL")?.replace(/\/+$/, "");
  if (!base) return json(503, { error: "Calls aren't available yet." });
  let raw: Record<string, unknown>;
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const body =
    raw["action"] === "session"
      ? { action: "session", walletId: raw["walletId"], voice: raw["voice"] }
      : { action: "voices" };
  try {
    const res = await fetch(`${base}/functions/v1/omegle-voice`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return new Response(await res.text(), {
      status: res.status,
      headers: { "content-type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't pick up right now. Try again in a minute." });
  }
}
