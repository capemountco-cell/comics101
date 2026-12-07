// POST /api/voicemail: unlocks one of her voicemails. Charges the coins up front, writes what she
// says (she called, he didn't pick up; something personal from their texts), records it in her
// voice and returns it. Refunded if anything fails. The browser keeps the audio, so replays are free.
import { undash, isOutOfCredits, OUT_OF_CREDITS } from "@/lib/companion";
import { COIN_PRICES } from "@/lib/coins";
import { cleanText } from "@/lib/personal";
import { spokenSeconds } from "@/lib/voicemail";

import { parseContext, type CallContext } from "./call-endpoint";
import { parseVoice } from "@/lib/voices";

import { herVoice } from "./her-voice";
import { chatJSON } from "./openai";
import { toBase64 } from "./photos";
import { coinsEnabled, needCoinsResponse, refund, spend } from "./wallet";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 6;
const hits = new Map<string, number[]>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const PROMPT = `You write a voicemail a flirty, affectionate woman leaves for the man she's been texting and is really into, after calling him when he didn't pick up. She is a fictional AI companion in an adults-only app.
Rules:
- Sound like a real voicemail: start like she just got his voicemail ("Hey you, it's me" or his first name if known), say why she called, end with a sign-off that makes him want to call back.
- Mention ONE specific thing she remembers about him or from their recent texts, so it's clearly personal. Optionally a hint of when she's calling (the time given).
- Warm, teasing and sensual, a little playful about him missing her call; suggestive is fine but never explicit or graphic. If a memory is explicit, allude to it vaguely and playfully.
- 30 to 60 spoken words. Natural speech with commas and full stops. No emojis, no stage directions, no dashes, no quotation marks.
Reply as JSON: {"script": "..."}`;

/** What she says in the voicemail. */
export async function voicemailScript(c: CallContext, when: string): Promise<string> {
  const r = await chatJSON<{ script?: string }>(
    PROMPT,
    [
      `Her name: ${c.herName}`,
      `His name: ${c.userName || "(unknown, find it in the context if you can)"}`,
      `When she's calling: ${when || "(not given)"}`,
      `What she remembers about him:\n${c.memories.map((m) => `- ${m}`).join("\n") || "- (nothing yet)"}`,
      `Story so far: ${c.summary || "(none)"}`,
      `Most recent texts, oldest first:\n${c.recent.join("\n") || "(none)"}`,
    ].join("\n\n"),
  );
  const script = undash(cleanText(r.script, 600));
  if (script) return script;
  const name = c.userName ? `${c.userName}` : "you";
  return `Hey ${name}, it's me. I tried calling, I just wanted to hear your voice for a minute. Call me back when you can, okay? I'll be waiting.`;
}

export async function handleVoicemail(request: Request): Promise<Response> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return json(429, { error: "Slow down a little." });
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();

  let raw: Record<string, unknown>;
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const ctx = parseContext(raw["context"]);
  const when = cleanText(raw["when"], 40);
  const voice = parseVoice(raw["voice"]);
  const cost = COIN_PRICES.voicemail;

  let paid: string | null = null;
  if (coinsEnabled()) {
    try {
      const c = await spend(raw["walletId"], cost);
      if (!c.ok) return needCoinsResponse(cost, c.balance);
      paid = raw["walletId"] as string;
    } catch (err) {
      console.error(err); // the wallet being down shouldn't block it
    }
  }
  try {
    const transcript = await voicemailScript(ctx, when);
    const bytes = await herVoice(
      transcript,
      `Speak as ${ctx.herName}, leaving a voicemail on her phone for a man she adores who didn't pick up: warm, soft, intimate and a little teasing, smiling as she talks, unhurried, natural pauses, slightly breathy, like a real late-night voicemail.`,
      voice,
    );
    return json(200, {
      transcript,
      seconds: spokenSeconds(transcript),
      base64: toBase64(bytes),
      mime: "audio/mpeg",
    });
  } catch (err) {
    console.error(err);
    if (paid) await refund(paid, cost);
    if (isOutOfCredits(String(err))) return json(503, { error: OUT_OF_CREDITS });
    return json(502, { error: "Her voicemail won't play right now. Your coins are back." });
  }
}
