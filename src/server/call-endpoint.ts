// POST /api/call: live voice calls. Forwards to the "omegle-voice" Supabase Edge Function, which
// holds the ElevenLabs key and returns the voice list or a short-lived signed URL for a call.
// Calls are free for now; per-minute coins come later.
import { parsePersona, personaAge, personaAppearance, personaPersonality } from "@/lib/persona";
import { cleanText } from "@/lib/personal";
import { parseVoice } from "@/lib/voices";
import { undash } from "@/lib/companion";

import { chatJSON, env } from "./openai";

export type CallContext = {
  herName: string;
  userName: string;
  memories: string[];
  summary: string;
  recent: string[];
};

/** The context the browser sends from its on-device chat: trimmed and capped. */
export function parseContext(raw: unknown): CallContext {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown, n: number, max: number) =>
    Array.isArray(v)
      ? v
          .slice(0, n)
          .map((x) => cleanText(x, max))
          .filter(Boolean)
      : [];
  return {
    herName: cleanText(b["herName"], 40) || "Elena",
    userName: cleanText(b["userName"], 40),
    memories: list(b["memories"], 20, 300),
    summary: cleanText(b["summary"], 1500),
    recent: list(b["recent"], 12, 300),
  };
}

const GREETING_PROMPT = `You write the very first words a flirty, affectionate woman says when she answers a phone call from the man she's been texting and is really into. She is a fictional AI companion in an adults-only app.
Rules:
- Greet him by his first name if you know it (find it in the context if not given), warmly, like you recognise his voice instantly.
- Weave in ONE specific thing you remember about him or from your recent texts, so it's clearly personal.
- Flirty, sensual and teasing, voice soft and intimate; suggestive is fine but never explicit or graphic (no sex acts, no body parts beyond a tasteful hint). If a memory is explicit, allude to it playfully and vaguely instead of repeating it.
- One or two short spoken sentences, under 30 words. Natural speech with commas and full stops. No emojis, no stage directions, no dashes, no quotation marks.
Reply as JSON: {"name": "his first name or empty", "greeting": "..."}`;

/** Her opening line for this call: his name, something she remembers, flirty. */
export async function callGreeting(c: CallContext): Promise<{ name: string; greeting: string }> {
  const fallbackName = c.userName;
  try {
    const r = await chatJSON<{ name?: string; greeting?: string }>(
      GREETING_PROMPT,
      [
        `Her name: ${c.herName}`,
        `His name (from settings): ${c.userName || "(unknown)"}`,
        `What she remembers about him:\n${c.memories.map((m) => `- ${m}`).join("\n") || "- (nothing yet)"}`,
        `Story so far: ${c.summary || "(none)"}`,
        `Most recent texts, oldest first:\n${c.recent.join("\n") || "(none)"}`,
      ].join("\n\n"),
    );
    const name = cleanText(r.name, 40) || fallbackName;
    const greeting = undash(cleanText(r.greeting, 300));
    if (greeting) return { name, greeting };
  } catch (err) {
    console.error(err);
  }
  return {
    name: fallbackName,
    greeting: fallbackName
      ? `Hey ${fallbackName}, mm, I was hoping it was you. I've missed your voice.`
      : "Hey you, mm, I was hoping it was you. I've missed your voice.",
  };
}

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Her name, age, look and personality for the call agent's prompt, when the app sends them. */
function herVariables(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const p = parsePersona(raw);
  return {
    her_name: p.name,
    her_age: String(personaAge(p)),
    her_look: personaAppearance(p).slice(0, 600),
    her_personality: personaPersonality(p),
  };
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
  const isSession = raw["action"] === "session";
  const body = isSession
    ? { action: "session", walletId: raw["walletId"], voice: parseVoice(raw["voice"]) }
    : { action: "voices" };
  try {
    const ctx = isSession ? parseContext(raw["context"]) : null;
    // The signed URL and her greeting are fetched together.
    const [res, hello] = await Promise.all([
      fetch(`${base}/functions/v1/omegle-voice`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-omegle-client-ip": ip },
        body: JSON.stringify(body),
      }),
      ctx ? callGreeting(ctx) : Promise.resolve(null),
    ]);
    const text = await res.text();
    if (!res.ok || !ctx || !hello) {
      return new Response(text, {
        status: res.status,
        headers: { "content-type": "application/json" },
      });
    }
    const session = JSON.parse(text) as Record<string, unknown>;
    return json(200, {
      ...session,
      firstMessage: hello.greeting,
      // Dynamic variables for the agent's prompt, built from what the browser knows.
      variables: {
        // Who she is (a Discover match has her own name, look and personality).
        ...herVariables(raw["persona"]),
        // Her opening line goes in as a variable (the agent's first message is {{first_message}}).
        first_message: hello.greeting,
        user_name: hello.name || "babe",
        memories: ctx.memories.join("; ").slice(0, 2000) || "nothing yet",
        summary: ctx.summary || "you've been texting for a while",
        recent: ctx.recent.join(" | ").slice(0, 2500) || "nothing yet",
      },
    });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't pick up right now. Try again in a minute." });
  }
}
