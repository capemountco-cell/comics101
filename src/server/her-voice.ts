// Her recorded voice (voicemails, voice notes) in the same ElevenLabs voice as her live calls.
// The "omegle-voice" Edge Function holds the ElevenLabs key and voice; it only speaks for callers
// that send the wallet project's service key, which this server has. There is no other voice:
// if it fails this throws, and the caller refunds the coins.
import { env } from "./openai";

export async function herVoice(
  text: string,
  _instructions: string,
  /** Ignored: she always speaks as Hope. Kept so older callers still compile. */
  _voice?: string,
): Promise<Uint8Array> {
  const base = env("WALLET_DB_URL")?.replace(/\/+$/, "");
  const key = env("WALLET_DB_SERVICE_KEY");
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
