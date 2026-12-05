// omegle-mobile: the server for the iOS app, deployed to the "fillsign" Supabase project.
//
// It reuses the web app's own chat and photo code (src/lib, src/server), bundled into index.js by
// `node scripts/build-mobile-function.mjs`, so both apps share one Elena. Edit this file or the
// shared code, rebuild, and redeploy index.js. Never edit index.js by hand.
//
// POST { action: "chat", history, message, userName?, memories?, summary?, timeZone? }
//   -> { text, photo?: PhotoRequest }      her reply, and the photo she decided to send
// POST { action: "photo", request, history }
//   -> { base64, caption, note? }          the photo (JPEG) and what it shows
// POST ?status=1 -> which secret holds the OpenAI key (its name only) and the models.
//
// The OpenAI key stays in this project's Edge Function secrets: the phone never sees it.
// Without accounts anyone can call this, so it is rate-limited per device and per IP.
import { character } from "@/lib/character";
import {
  SEND_PHOTO_TOOL,
  buildSystemPrompt,
  photoRequestAllowed,
  recentPhotoCaptions,
  repeatsRecentPhoto,
  undash,
  type PhotoRequest,
  type Turn,
} from "@/lib/companion";
import { DEFAULT_PERSONA } from "@/lib/persona";
import { models, openaiKey, streamChat, type ChatMessage } from "@/server/openai";
import {
  failureLine,
  loadReferences,
  makePhoto,
  photoMismatchLine,
  photoTeaser,
  toBase64,
  varyRepeatedPhoto,
} from "@/server/photos";

declare const Deno: {
  env: { toObject(): Record<string, string>; get(k: string): string | undefined };
  serve(h: (req: Request) => Response | Promise<Response>): void;
};

/** Where her default reference photos are served (the web app's public files). */
const ORIGIN = "https://comics101.lovable.app";
const LIMITS = { history: 40, message: 4000, memories: 40, summary: 3000 };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-omegle-device",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

/** The secret holding the OpenAI key (OMEGLE_OPENAI_KEY, else OPENAI_API_KEY), or null. */
export function openaiKeyName(names: string[]): string | null {
  if (names.includes("OMEGLE_OPENAI_KEY")) return "OMEGLE_OPENAI_KEY";
  if (names.includes("OPENAI_API_KEY")) return "OPENAI_API_KEY";
  return null;
}

const WINDOW_MS = 10 * 60_000;
const MAX_CHATS = 60;
const MAX_PHOTOS = 12;
const hits = new Map<string, number[]>();

/** At most `max` calls per device and per IP in 10 minutes (per instance: a speed bump). */
function allowed(req: Request, kind: string, max: number): boolean {
  const ip =
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "?";
  const device = (req.headers.get("x-omegle-device") ?? "").slice(0, 64);
  const now = Date.now();
  for (const key of [`${kind}:ip:${ip}`, ...(device ? [`${kind}:dev:${device}`] : [])]) {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= max) return false;
    hits.set(key, [...recent, now]);
  }
  if (hits.size > 5000) hits.clear();
  return true;
}

function turns(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-LIMITS.history)
    .filter(
      (t): t is Turn =>
        !!t &&
        typeof t === "object" &&
        ((t as Turn).role === "user" || (t as Turn).role === "assistant") &&
        typeof (t as Turn).content === "string",
    )
    .map((t) => ({ role: t.role, content: t.content.slice(0, LIMITS.message) }));
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max).trim() : "");

export function parsePhotoRequest(raw: unknown): PhotoRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const framing = ["selfie", "mirror selfie", "photo taken by a friend"].includes(
    str(r.framing, 40),
  )
    ? (str(r.framing, 40) as PhotoRequest["framing"])
    : "selfie";
  const req: PhotoRequest = {
    scene: str(r.scene, 300),
    outfit: str(r.outfit, 300),
    pose: str(r.pose, 300),
    framing,
    mood: str(r.mood, 100),
  };
  return req.scene && req.outfit ? req : null;
}

/** Her reply to one message: the text and, when she sends one, the photo she described. */
async function chat(body: Record<string, unknown>): Promise<Response> {
  const message = str(body.message, LIMITS.message);
  if (!message) return json(400, { error: "Empty message." });
  const history = turns(body.history);
  const memories = Array.isArray(body.memories)
    ? body.memories
        .slice(0, LIMITS.memories)
        .filter((m): m is string => typeof m === "string")
        .map((content) => ({ content: content.slice(0, 300), importance: 3 }))
    : [];
  const system = buildSystemPrompt({
    userName: str(body.userName, 40) || null,
    memories: memories as never,
    summary: str(body.summary, LIMITS.summary),
    now: new Date(),
    timeZone: str(body.timeZone, 60) || null,
    persona: DEFAULT_PERSONA,
  });
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...history,
    { role: "user", content: message },
  ];

  const upstream = await streamChat({ messages, tools: [SEND_PHOTO_TOOL] });
  const reader = upstream.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let text = "";
  let toolName = "";
  let toolArgs = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      const chunk = JSON.parse(payload) as {
        choices?: {
          delta?: {
            content?: string;
            tool_calls?: { function?: { name?: string; arguments?: string } }[];
          };
        }[];
      };
      const delta = chunk.choices?.[0]?.delta;
      if (delta?.content) text += delta.content;
      for (const call of delta?.tool_calls ?? []) {
        if (call.function?.name) toolName = call.function.name;
        if (call.function?.arguments) toolArgs += call.function.arguments;
      }
    }
  }

  let photo: PhotoRequest | null = null;
  if (toolName === "send_photo") {
    try {
      photo = parsePhotoRequest(JSON.parse(toolArgs));
    } catch {
      photo = null;
    }
    if (photo && !photoRequestAllowed(photo)) photo = null;
    if (photo) {
      const recent = recentPhotoCaptions(history);
      if (repeatsRecentPhoto(photo.outfit, recent)) photo = await varyRepeatedPhoto(photo, recent);
      // Never a silent photo: if she wrote nothing, a short teaser goes first.
      if (!text.trim()) text = await photoTeaser(message, history);
    }
  }
  text = undash(text.trim());
  if (!text && !photo) text = "mm, say that again? my phone just did something weird";
  return json(200, { text, ...(photo ? { photo } : {}) });
}

/** Makes the photo she announced, from her reference photos. */
async function photo(body: Record<string, unknown>): Promise<Response> {
  const req = parsePhotoRequest(body.request);
  if (!req || !photoRequestAllowed(req)) return json(400, { error: "Bad photo request." });
  const history = turns(body.history);
  const references = await loadReferences(ORIGIN);
  const { bytes, sentAs } = await makePhoto(
    req,
    references,
    "medium",
    undefined,
    recentPhotoCaptions(history),
    DEFAULT_PERSONA,
  );
  if (!bytes) return json(200, { failed: true, text: await failureLine(history) });
  const caption = `[photo: ${sentAs.framing}, ${sentAs.outfit}, ${sentAs.scene}]`;
  const note = await photoMismatchLine(history, sentAs);
  return json(200, { base64: toBase64(bytes), caption, ...(note ? { note } : {}) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const keyName = openaiKeyName(Object.keys(Deno.env.toObject()));
  if (new URL(req.url).searchParams.get("status") === "1") {
    return json(200, {
      key: keyName,
      chatModel: models.chat(),
      imageModel: models.image(),
      character: character.name,
    });
  }
  if (!keyName) return json(503, { error: "She isn't set up yet." });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  try {
    openaiKey();
    if (body.action === "chat") {
      if (!allowed(req, "chat", MAX_CHATS)) return json(429, { error: "Slow down a little." });
      return await chat(body);
    }
    if (body.action === "photo") {
      if (!allowed(req, "photo", MAX_PHOTOS)) return json(429, { error: "Slow down a little." });
      return await photo(body);
    }
    return json(400, { error: "Unknown action" });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't reply right now. Try again in a minute." });
  }
});
