// POST /api/chat: stateless. The browser sends the message plus the context it keeps on
// the device (recent history, memories, summary); the reply streams back as server-sent
// events, followed by any new memories and an updated summary for the browser to save.
import { character } from "@/lib/character";
import {
  MEMORY_EXTRACTION_PROMPT,
  MEMORY_KINDS,
  SUMMARY_PROMPT,
  buildSystemPrompt,
  parseChatRequest,
  photoRequestAllowed,
  type ChatEvent,
  type ChatRequest,
  type Memory,
  recentPhotoCaptions,
  repeatsRecentPhoto,
  type PhotoRequest,
  type Turn,
} from "@/lib/companion";

import { chatJSON, streamChat, type ChatMessage } from "./openai";
import {
  failureLine,
  failureReason,
  loadReferences,
  makePhoto,
  photoTeaser,
  varyRepeatedPhoto,
} from "./photos";

const SEND_PHOTO_TOOL = {
  type: "function",
  function: {
    name: "send_photo",
    description: `Send the user a photo of yourself (${character.name}). Describe the shot in detail.`,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["scene", "outfit", "pose", "framing", "mood"],
      properties: {
        scene: {
          type: "string",
          description:
            "Where you are and the lighting, e.g. 'my bedroom, warm lamp light, late evening'",
        },
        outfit: {
          type: "string",
          description:
            "What you're wearing, specific: fabric, cut and colour, and different from your recent photos. Usually a low-cut or tight top that shows cleavage; lace, stockings, garter belts, sheer layers and skirts for flirtier shots; a playful adult costume when dressing up.",
        },
        pose: { type: "string", description: "Pose and facial expression" },
        framing: { type: "string", enum: ["selfie", "mirror selfie", "photo taken by a friend"] },
        mood: { type: "string", description: "e.g. playful, sultry, cosy, sleepy" },
      },
    },
  },
};

// Best-effort abuse brake: without accounts anyone can call this endpoint, so cap
// requests per IP. It lives in one server instance's memory, so treat it as a speed
// bump; add a rate-limiting rule at your host for real protection.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function handleChat(request: Request): Promise<Response> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  if (rateLimited(ip)) return json(429, { error: "Slow down a little. Try again in a minute." });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const req = parseChatRequest(raw);
  if (!req) return json(400, { error: "Message must be 1-4000 characters." });

  const system = buildSystemPrompt({
    userName: req.userName,
    memories: req.memories,
    summary: req.summary,
    now: new Date(),
    timeZone: req.timeZone,
  });
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...req.history,
    { role: "user", content: req.message },
  ];

  let upstream: Response;
  try {
    upstream = await streamChat({ messages, tools: [SEND_PHOTO_TOOL] });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't reply right now. Check the OpenAI key and try again." });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const send = (e: ChatEvent) => write(`data: ${JSON.stringify(e)}\n\n`);
      // A comment line every few seconds keeps phones and proxies from closing the connection
      // while a photo is being made (clients ignore it).
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), 5000);
      let reply = "";
      let toolName = "";
      let toolArgs = "";

      try {
        const reader = upstream.body!.getReader();
        const decoder = new TextDecoder();
        let buf = "";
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
            if (delta?.content) {
              reply += delta.content;
              send({ type: "text", delta: delta.content });
            }
            for (const call of delta?.tool_calls ?? []) {
              if (call.function?.name) toolName = call.function.name;
              if (call.function?.arguments) toolArgs += call.function.arguments;
            }
          }
        }

        let photoNote = "";
        if (toolName === "send_photo") {
          // Never send a silent photo: if she wrote nothing, add a short teaser first.
          if (!reply.trim()) {
            reply = await photoTeaser(req.message, req.history);
            send({ type: "text", delta: reply });
          }
          send({ type: "photo_pending" });
          photoNote = await sendPhoto(toolArgs, send, new URL(request.url).origin, req.history);
        }

        send({ type: "done" });

        // Bookkeeping after the user already has the full reply.
        const exchange = `User: ${req.message}\n${character.name}: ${reply}${photoNote ? `\n${photoNote}` : ""}`;
        const [mem, sum] = await Promise.allSettled([
          extractMemories(exchange, req.memories),
          summarize(req),
        ]);
        if (mem.status === "fulfilled" && mem.value.length)
          send({ type: "memories", items: mem.value });
        if (sum.status === "fulfilled" && sum.value) send({ type: "summary", text: sum.value });
      } catch (err) {
        console.error(err);
        send({ type: "error", message: "She lost signal for a second. Try again." });
      } finally {
        clearInterval(keepAlive);
        closed = true;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}

/** Generates a photo and streams it to the browser. Returns a line for memory. */
/** Generates, stores and announces a photo. Returns a line describing it for memory. */
async function sendPhoto(
  rawArgs: string,
  send: (e: ChatEvent) => void,
  origin: string,
  history: Turn[],
): Promise<string> {
  const fail = async (reason: string) => {
    console.warn(`No photo sent: ${reason}`);
    send({ type: "photo_failed", text: await failureLine(history), reason });
    return `${character.name} tried to send a photo but it didn't work.`;
  };

  let req: PhotoRequest;
  try {
    req = JSON.parse(rawArgs) as PhotoRequest;
  } catch {
    return fail("The photo request was malformed.");
  }
  if (!photoRequestAllowed(req)) return fail("Blocked: the request hinted at a minor.");

  // If she picked an outfit she just wore, swap it for something clearly different first.
  const recent = recentPhotoCaptions(history);
  if (repeatsRecentPhoto(req.outfit, recent)) req = await varyRepeatedPhoto(req, recent);

  const { bytes, attempts, sentAs } = await makePhoto(
    req,
    await loadReferences(origin),
    "medium",
    (attempt, expectMs) => send({ type: "photo_progress", attempt, expectMs }),
    recent,
  );
  if (!bytes) return fail(failureReason(attempts));

  // The caption is saved with the photo so she remembers what she sent.
  const caption = `[photo: ${sentAs.framing}, ${sentAs.outfit}, ${sentAs.scene}]`;
  send({ type: "photo", base64: toBase64(bytes), mime: "image/jpeg", caption });
  return `${character.name} sent a photo: ${caption}`;
}

async function extractMemories(exchange: string, known: Memory[]): Promise<Memory[]> {
  const result = await chatJSON<{ memories?: Memory[] }>(
    MEMORY_EXTRACTION_PROMPT,
    `Already known:\n${known.map((m) => `- ${m.content}`).join("\n") || "- (nothing)"}\n\nLatest exchange:\n${exchange}`,
  );
  const knownSet = new Set(known.map((m) => m.content.toLowerCase()));
  return (result.memories ?? [])
    .filter((m) => typeof m.content === "string" && m.content.trim().length > 3)
    .filter((m) => !knownSet.has(m.content.trim().toLowerCase()))
    .slice(0, 6)
    .map((m) => ({
      content: m.content.trim().slice(0, 500),
      kind: (MEMORY_KINDS as readonly string[]).includes(m.kind) ? m.kind : "fact",
      importance: Math.min(5, Math.max(1, Math.round(Number(m.importance) || 3))),
    }));
}

async function summarize(req: ChatRequest): Promise<string | null> {
  if (req.toSummarize.length === 0) return null;
  const transcript = req.toSummarize
    .map((m) => `${m.role === "user" ? "User" : character.name}: ${m.content}`)
    .join("\n");
  const result = await chatJSON<{ summary?: string }>(
    SUMMARY_PROMPT,
    `Existing summary:\n${req.summary || "(none)"}\n\nNew messages:\n${transcript}`,
  );
  return result.summary ? result.summary.slice(0, 4000) : null;
}
