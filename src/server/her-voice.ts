// Her recorded voice (voicemails, voice notes) in the same ElevenLabs voice as her live calls.
// The "omegle-voice" Edge Function holds the ElevenLabs key and voice; it only speaks for callers
// that send the wallet project's service key, which this server has. If that isn't set up or
// fails, OpenAI's text-to-speech is the fallback, so a paid voicemail still arrives.
import { env, speak } from "./openai";

export async function herVoice(
  text: string,
  instructions: string,
  /** One of VOICES (a Discover match's own voice); her default when left out. */
  voice?: string,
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
        body: JSON.stringify({ action: "speak", text, ...(voice ? { voice } : {}) }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok && res.headers.get("content-type")?.startsWith("audio/")) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > 0) return bytes;
      }
      console.warn(`Her call voice failed (${res.status}); using the fallback voice.`);
    } catch (err) {
      console.warn("Her call voice failed; using the fallback voice.", err);
    }
  }
  return speak(text, instructions);
}
