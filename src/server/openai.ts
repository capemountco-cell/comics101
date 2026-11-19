// Thin wrappers over the OpenAI REST API. Server-only: never import this from browser code.

export function env(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env[name] : undefined;
  const fromVite = (import.meta.env as Record<string, string | undefined>)[name];
  return fromProcess || fromVite || undefined;
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing ${name}. Add it to your secrets / .env (see .env.example).`);
  return v;
}

export const models = {
  chat: () => env("OPENAI_CHAT_MODEL") || "gpt-4.1",
  memory: () => env("OPENAI_MEMORY_MODEL") || "gpt-4.1-mini",
  image: () => env("OPENAI_IMAGE_MODEL") || "gpt-image-1",
};

const BASE = env("OPENAI_BASE_URL") || "https://api.openai.com/v1";

function headers(): HeadersInit {
  return {
    Authorization: `Bearer ${requireEnv("OPENAI_API_KEY")}`,
    "Content-Type": "application/json",
  };
}

/** Reasoning models (gpt-5*, o-series) reject sampling params like temperature. */
function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/.test(model);
}

export type ChatMessage =
  { role: "system" | "user"; content: string } | { role: "assistant"; content: string };

export async function streamChat(body: {
  messages: ChatMessage[];
  tools?: unknown[];
}): Promise<Response> {
  const model = models.chat();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model,
      stream: true,
      messages: body.messages,
      ...(body.tools ? { tools: body.tools, parallel_tool_calls: false } : {}),
      max_completion_tokens: isReasoningModel(model) ? 2000 : 400,
      ...(isReasoningModel(model)
        ? {}
        : { temperature: 0.9, presence_penalty: 0.4, frequency_penalty: 0.3 }),
    }),
  });
  if (!res.ok || !res.body) {
    throw new Error(`OpenAI chat failed (${res.status}): ${await res.text()}`);
  }
  return res;
}

export async function chatJSON<T>(system: string, user: string): Promise<T> {
  const model = models.memory();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(isReasoningModel(model) ? {} : { temperature: 0.2 }),
    }),
  });
  if (!res.ok) throw new Error(`OpenAI JSON call failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(data.choices[0]?.message.content ?? "{}") as T;
}

/**
 * Makes a new photo that keeps the face from the reference images (OpenAI image edits with
 * high input fidelity). Falls back to a description-only image if the request fails for any
 * reason other than a content refusal.
 */
export async function generateImageWithReferences(
  prompt: string,
  references: Blob[],
): Promise<ImageResult> {
  if (references.length === 0) return generateImage(prompt);
  const form = new FormData();
  form.append("model", models.image());
  form.append("prompt", prompt);
  form.append("size", "1024x1536");
  form.append("quality", "medium");
  form.append("input_fidelity", "high");
  form.append("output_format", "jpeg");
  form.append("output_compression", "85");
  references.forEach((blob, i) => form.append("image[]", blob, `reference-${i + 1}.jpg`));

  const res = await fetch(`${BASE}/images/edits`, {
    method: "POST",
    headers: { Authorization: `Bearer ${requireEnv("OPENAI_API_KEY")}` },
    body: form,
  });
  const result = await readImageResponse(res);
  if (result.ok || result.refused) return result;
  console.warn(`${result.message}; falling back to description-only photo`);
  return generateImage(prompt);
}

async function readImageResponse(res: Response): Promise<ImageResult> {
  if (!res.ok) {
    const text = await res.text();
    const refused = res.status === 400 && /moderation|safety|content_policy|blocked/i.test(text);
    return { ok: false, refused, message: `OpenAI image failed (${res.status}): ${text}` };
  }
  const data = (await res.json()) as { data: { b64_json?: string }[] };
  const b64 = data.data[0]?.b64_json;
  if (!b64) return { ok: false, refused: false, message: "OpenAI returned no image data" };
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ok: true, bytes };
}

export type ImageResult =
  { ok: true; bytes: Uint8Array } | { ok: false; refused: boolean; message: string };

export async function generateImage(prompt: string): Promise<ImageResult> {
  const res = await fetch(`${BASE}/images/generations`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: models.image(),
      prompt,
      size: "1024x1536",
      quality: "medium",
      output_format: "jpeg",
      output_compression: 85,
      n: 1,
    }),
  });
  return readImageResponse(res);
}
