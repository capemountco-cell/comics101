// Her recorded voice (voicemails, voice notes) in the same ElevenLabs voice as her live calls.
// The "omegle-voice" Edge Function holds the ElevenLabs key and voice. Paid audio (voicemails)
// needs the wallet project's service key; her free Discover hello can also use omegle-voice's
// public, rate-limited "hello" action, so it works even where that key isn't set. There is no
// other voice: if it fails this throws, and the caller refunds.
import { env } from "./openai";

export async function herVoice(
  text: string,
  _instructions: string,
  /** Ignored: she always speaks as Hope. Kept so older callers still compile. */
  _voice?: string,
  /** Her free Discover hello: may use the public action, on behalf of this client IP. */
  hello?: { clientIp: string },
): Promise<Uint8Array> {
  const base = env("WALLET_DB_URL")?.replace(/\/+$/, "");
  const key = env("WALLET_DB_SERVICE_KEY");
  if (base && hello) {
    try {
      const res = await fetch(`${base}/functions/v1/omegle-voice`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-omegle-client-ip": hello.clientIp },
        body: JSON.stringify({ action: "hello", text: text.slice(0, 320) }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok && res.headers.get("content-type")?.startsWith("audio/")) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > 0) return bytes;
      }
      console.warn(
        `Her hello failed (${res.status}): ${(await res.text().catch(() => "")).slice(0, 200)}`,
      );
    } catch (err) {
      console.warn("Her hello failed.", err);
    }
    throw new Error("Her voice isn't available right now.");
  }
  if (base && key) {
    try {
      const res = await fetch(`${base}/functions/v1/omegle-voice`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          apikey: key,
        },
        body: JSON.stringify({ action: "speak", text }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok && res.headers.get("content-type")?.startsWith("audio/")) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > 0) return bytes;
      }
      console.warn(`Her voice failed (${res.status}).`);
    } catch (err) {
      console.warn("Her voice failed.", err);
    }
  }
  throw new Error("Her voice isn't available right now.");
}
