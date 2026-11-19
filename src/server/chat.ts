// POST /api/chat: one user message in, her reply streamed back as server-sent events.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { character } from "@/lib/character";
import {
  PHOTO_REFUSED_LINES,
  buildImagePrompt,
  buildSystemPrompt,
  isAdult,
  photoRequestAllowed,
  type ChatEvent,
  type PhotoRequest,
} from "@/lib/companion";

import { RECENT_WINDOW, learnFromExchange, maybeSummarize, recallMemories } from "./memory";
import { generateImage, requireEnv, streamChat, type ChatMessage } from "./openai";

const BUCKET = "companion-images";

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
        outfit: { type: "string", description: "What you're wearing, specific" },
        pose: { type: "string", description: "Pose and facial expression" },
        framing: { type: "string", enum: ["selfie", "mirror selfie", "photo taken by a friend"] },
        mood: { type: "string", description: "e.g. playful, sultry, cosy, sleepy" },
      },
    },
  },
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function userClient(token: string): SupabaseClient {
  return createClient(requireEnv("VITE_SUPABASE_URL"), requireEnv("VITE_SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function pick<T>(xs: readonly T[]): T {
  return xs[Math.floor(Math.random() * xs.length)]!;
}

export async function handleChat(request: Request): Promise<Response> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "Sign in first." });

  let body: { message?: unknown; timeZone?: unknown };
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const text = typeof body.message === "string" ? body.message.trim() : "";
  if (!text || text.length > 4000)
    return json(400, { error: "Message must be 1-4000 characters." });
  const timeZone = typeof body.timeZone === "string" ? body.timeZone : undefined;

  const sb = userClient(token);
  const { data: auth, error: authError } = await sb.auth.getUser(token);
  if (authError || !auth.user) return json(401, { error: "Session expired. Sign in again." });
  const userId = auth.user.id;

  const { data: profile } = await sb
    .from("profiles")
    .select("display_name, birthdate")
    .maybeSingle();
  if (!profile || !isAdult(profile.birthdate)) return json(403, { error: "Adults only." });

  const { error: insertError } = await sb
    .from("messages")
    .insert({ user_id: userId, role: "user", content: text });
  if (insertError) return json(500, { error: insertError.message });

  const [history, state, memories] = await Promise.all([
    sb
      .from("messages")
      .select("role, content")
      .order("created_at", { ascending: false })
      .limit(RECENT_WINDOW),
    sb.from("conversation_state").select("summary").maybeSingle(),
    recallMemories(sb, text).catch(() => []),
  ]);

  const system = buildSystemPrompt({
    userName: profile.display_name,
    memories,
    summary: state.data?.summary ?? "",
    now: new Date(),
    ...(timeZone ? { timeZone } : {}),
  });
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...((history.data ?? []).reverse() as ChatMessage[]),
  ];

  const upstream = await streamChat({ messages, tools: [SEND_PHOTO_TOOL] });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      let reply = "";
      let toolName = "";
      let toolArgs = "";

      try {
        // Relay text as it arrives and collect any send_photo call.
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

        if (reply.trim()) {
          await sb
            .from("messages")
            .insert({ user_id: userId, role: "assistant", content: reply.trim() });
        }

        let photoNote = "";
        if (toolName === "send_photo") {
          send({ type: "photo_pending" });
          photoNote = await sendPhoto(sb, userId, toolArgs, send);
        }

        send({ type: "done" });

        // Background bookkeeping after the user already has the full reply.
        const exchange = `User: ${text}\n${character.name}: ${reply}${photoNote ? `\n${photoNote}` : ""}`;
        await Promise.allSettled([
          learnFromExchange(sb, userId, exchange, memories),
          maybeSummarize(sb, userId),
        ]);
      } catch (err) {
        console.error(err);
        send({ type: "error", message: "She lost signal for a second. Try again." });
      } finally {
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

/** Generates, stores and announces a photo. Returns a line describing it for memory. */
async function sendPhoto(
  sb: SupabaseClient,
  userId: string,
  rawArgs: string,
  send: (e: ChatEvent) => void,
): Promise<string> {
  const refuse = async () => {
    const line = pick(PHOTO_REFUSED_LINES);
    const { data } = await sb
      .from("messages")
      .insert({ user_id: userId, role: "assistant", content: line })
      .select("id")
      .single();
    send({ type: "photo_failed", id: data?.id ?? null, text: line });
    return `${character.name} tried to send a photo but it didn't work.`;
  };

  let req: PhotoRequest;
  try {
    req = JSON.parse(rawArgs) as PhotoRequest;
  } catch {
    return refuse();
  }
  if (!photoRequestAllowed(req)) return refuse();

  const image = await generateImage(buildImagePrompt(req));
  if (!image.ok) {
    console.warn(image.message);
    return refuse();
  }

  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const upload = await sb.storage
    .from(BUCKET)
    .upload(path, image.bytes, { contentType: "image/jpeg" });
  if (upload.error) {
    console.error(upload.error);
    return refuse();
  }

  // The bracketed caption stays in history so she remembers what she sent.
  const caption = `[photo: ${req.framing}, ${req.outfit}, ${req.scene}]`;
  const { data: row } = await sb
    .from("messages")
    .insert({ user_id: userId, role: "assistant", content: caption, image_path: path })
    .select("id")
    .single();
  const { data: signed } = await sb.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  send({ type: "photo", id: row?.id ?? path, path, url: signed?.signedUrl ?? "" });
  return `${character.name} sent a photo: ${caption}`;
}
