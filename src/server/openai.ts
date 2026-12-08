// Thin wrappers over the OpenAI REST API. Server-only: never import this from browser code.

/**
 * Public settings with a default, used when no secret of that name is set. WALLET_DB_URL is the
 * "kazaa" Supabase project (omegle-voice and the wallets); its URL is public, unlike its service
 * key, so coins stay off without WALLET_DB_SERVICE_KEY while calls still work.
 */
const DEFAULTS: Record<string, string> = {
  WALLET_DB_URL: "https://owmjaetntlnugtaelvkr.supabase.co",
};

export function env(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env[name] : undefined;
  const fromVite = (import.meta.env as Record<string, string | undefined>)[name];
  return fromProcess || fromVite || DEFAULTS[name] || undefined;
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing ${name}. Add it to your secrets / .env (see .env.example).`);
  return v;
}

/**
 * This app's own OpenAI key. OMEGLE_OPENAI_KEY is used only by this project, so its usage and
 * limits stay separate from other apps; OPENAI_API_KEY is the fallback until it is set.
 */
export const OPENAI_KEY_NAMES = ["OMEGLE_OPENAI_KEY", "OPENAI_API_KEY"] as const;

export function openaiKey(): string {
  for (const n of OPENAI_KEY_NAMES) {
    const v = env(n);
    if (v) return v;
  }
  throw new Error("Missing OMEGLE_OPENAI_KEY. Add it to your secrets / .env (see .env.example).");
}

export const models = {
  chat: () => env("OPENAI_CHAT_MODEL") || "gpt-4.1",
  memory: () => env("OPENAI_MEMORY_MODEL") || "gpt-4.1-mini",
  /** Main image model: best likeness with her reference photos. */
  image: () => env("OPENAI_IMAGE_MODEL") || "gpt-image-2.6-sunburst",
  /** Second image model, used without references: more permissive with lingerie. "none" disables. */
  imageFallback: () => {
    const v = env("OPENAI_IMAGE_FALLBACK_MODEL") || "gpt-image-2";
    return v === "none" ? null : v;
  },
  /** Text-to-speech for her personal voice notes. */
  voice: () => env("OPENAI_TTS_MODEL") || "gpt-4o-mini-tts",
  voiceName: () => env("OPENAI_TTS_VOICE") || "shimmer",
};

const BASE = env("OPENAI_BASE_URL") || "https://api.openai.com/v1";

function headers(): HeadersInit {
  return {
    Authorization: `Bearer ${openaiKey()}`,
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

export async function chatJSON<T>(
  system: string,
  user: string,
  opts: { temperature?: number } = {},
): Promise<T> {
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
      ...(isReasoningModel(model) ? {} : { temperature: opts.temperature ?? 0.2 }),
    }),
  });
  if (!res.ok) throw new Error(`OpenAI JSON call failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(data.choices[0]?.message.content ?? "{}") as T;
}

export type ImageResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; refused: boolean; status: number; message: string };

export type ImageRequest = {
  prompt: string;
  model: string;
  quality?: "low" | "medium" | "high";
  /** Reference photos to keep her face consistent (OpenAI image edits). */
  references?: Blob[];
};

/** One image request: gpt-image models via generations or edits (other models via generations). */
export async function requestImage(r: ImageRequest): Promise<ImageResult> {
  const quality = r.quality ?? "medium";
  const isGptImage = /^gpt-image/.test(r.model);
  let res: Response;
  try {
    if (r.references?.length && isGptImage) {
      const form = new FormData();
      form.append("model", r.model);
      form.append("prompt", r.prompt);
      form.append("size", "1024x1536");
      form.append("quality", quality);
      // Only the gpt-image-1 family supports this; newer models reject it.
      if (/^gpt-image-1/.test(r.model)) form.append("input_fidelity", "high");
      form.append("output_format", "jpeg");
      r.references.forEach((blob, i) => form.append("image[]", blob, `reference-${i + 1}.jpg`));
      res = await fetch(`${BASE}/images/edits`, {
        method: "POST",
        headers: { Authorization: `Bearer ${openaiKey()}` },
        body: form,
      });
    } else if (isGptImage) {
      res = await fetch(`${BASE}/images/generations`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          model: r.model,
          prompt: r.prompt,
          size: "1024x1536",
          quality,
          // OpenAI's documented setting for less restrictive (still policy-compliant) filtering.
          moderation: "low",
          output_format: "jpeg",
          output_compression: 85,
          n: 1,
        }),
      });
    } else {
      res = await fetch(`${BASE}/images/generations`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          model: r.model,
          prompt: r.prompt.slice(0, 3900),
          size: "1024x1792",
          quality: "standard",
          response_format: "b64_json",
          n: 1,
        }),
      });
    }
  } catch (err) {
    return { ok: false, refused: false, status: 0, message: `Network error: ${String(err)}` };
  }
  return readImageResponse(res);
}

async function readImageResponse(res: Response): Promise<ImageResult> {
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    let code = "";
    try {
      const err = (JSON.parse(text) as { error?: { message?: string; code?: string } }).error;
      message = err?.message ?? text;
      code = err?.code ?? "";
    } catch {
      // not JSON
    }
    const refused =
      res.status === 400 &&
      (/moderation|safety|content_policy/i.test(code) ||
        /moderation|safety system|content policy|blocked/i.test(message));
    return { ok: false, refused, status: res.status, message: message.slice(0, 400) };
  }
  const data = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) {
    return { ok: false, refused: false, status: res.status, message: "No image data returned" };
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ok: true, bytes };
}

/** OpenAI moderation for customer-written text. Returns the flagged categories (empty: fine). */
export async function moderateText(text: string): Promise<string[]> {
  const res = await fetch(`${BASE}/moderations`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model: "omni-moderation-latest", input: text }),
  });
  if (!res.ok) throw new Error(`OpenAI moderation failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as {
    results: { flagged: boolean; categories: Record<string, boolean> }[];
  };
  const r = data.results[0];
  if (!r?.flagged) return [];
  return Object.entries(r.categories)
    .filter(([, on]) => on)
    .map(([k]) => k);
}

/** Speaks `text` in her voice. Returns mp3 bytes. */
export async function speak(text: string, instructions: string): Promise<Uint8Array> {
  const res = await fetch(`${BASE}/audio/speech`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: models.voice(),
      voice: models.voiceName(),
      input: text,
      instructions,
      response_format: "mp3",
    }),
  });
  if (!res.ok) throw new Error(`OpenAI speech failed (${res.status}): ${await res.text()}`);
  return new Uint8Array(await res.arrayBuffer());
}
