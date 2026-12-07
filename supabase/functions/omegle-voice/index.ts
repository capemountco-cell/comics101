// omegle-voice: live voice calls with Elena through ElevenLabs Agents.
// Lives in the shared "kazaa" Supabase project because the ElevenLabs key is stored here as an
// Edge Function secret. The browser never sees the key: it gets a short-lived signed URL.
//
// POST { action: "voices" }                         -> her voices with preview clips
// POST { action: "session", walletId, voice }       -> { signedUrl, voiceId }
// POST { action: "speak", text, voice? }             -> audio/mpeg in her voice (voicemails,
//      voice notes). Only the app's server may use it: it must send this project's service key.
// POST { action: "hello", text }                     -> audio/mpeg: her free 10-second Discover
//      voice note. No key needed (like a call session): short text only, rate-limited per IP
//      and per instance.
//
// `voice` (session and speak) is ignored: every call, voicemail and voice note, for every woman
// in the app, is Hope (src/lib/voices.ts). If the account hasn't added Hope from the Voice
// Library yet, she's added the first time she's used. No other voice ever stands in.
//
// The agent's prompt is fixed here (only dynamic variables can be set per call), so a caller can't
// repurpose the agent. Her opening line is the {{first_message}} variable, and each voice has its
// own agent. When the app has coins on, a call needs a valid wallet id; while coins are off (the
// free preview, no wallets exist) it needs none. Either way, calls are rate-limited per IP.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const XI = "https://api.elevenlabs.io/v1";
/** One agent per voice ("omegle-elena-v3-<voice id>"), so calls need no overrides. */
const AGENT_PREFIX = "omegle-elena-v3";

/**
 * Her voices. Voices in the ElevenLabs account's "My Voices" (ones you made, cloned or added from
 * the Voice Library) are used automatically, up to MAX_VOICES, newest first. PINNED, if set, picks
 * exactly which ones (voice ids or names, in order). With no voices of your own, these premade
 * ones are the fallback.
 */
const PINNED: string[] = [];
/** Her default voice: "Hope - Smooth talker". */
const DEFAULT_VOICE = "WAhoMTNdLdMoq1j3wf3I";
/** Every call, voicemail and voice note uses DEFAULT_VOICE. */
const VOICE_LOCKED = true;

/** The only voice spoken: Hope, found in the Voice Library if the account lacks it. */
const HER_VOICES: Record<string, { search: string; fallback: string }> = {
  [DEFAULT_VOICE]: { search: "Hope", fallback: DEFAULT_VOICE },
};

const usable = new Map<string, string>();

/**
 * The voice id to actually use for one of HER_VOICES: itself when the account has it (premade
 * or already added), else it's added from the Voice Library; failing that, its premade stand-in.
 */
async function usableVoice(id: string): Promise<string> {
  const meta = HER_VOICES[id];
  if (!meta) return DEFAULT_VOICE;
  const known = usable.get(id);
  if (known) return known;
  let result = meta.fallback;
  try {
    if ((await accountVoices()).some((v) => v.voice_id === id)) {
      result = id;
    } else {
      const found = await xi(`/shared-voices?page_size=50&search=${encodeURIComponent(meta.search)}`);
      const list = found.ok
        ? (((await found.json()) as { voices?: { voice_id: string; public_owner_id: string }[] }).voices ?? [])
        : [];
      const hit = list.find((v) => v.voice_id === id);
      if (hit) {
        const add = await xi(`/voices/add/${hit.public_owner_id}/${id}`, {
          method: "POST",
          body: JSON.stringify({ new_name: `omegle ${meta.search}`.slice(0, 40) }),
        });
        if (add.ok) {
          result = ((await add.json()) as { voice_id?: string }).voice_id ?? id;
          accountCache = null;
        } else {
          console.warn(`Couldn't add voice ${id} (${add.status}): ${await add.text()}`);
        }
      } else {
        console.warn(`Voice ${id} not found in the Voice Library`);
      }
    }
  } catch (err) {
    console.warn(`Voice ${id} check failed`, err);
    return meta.fallback; // not cached: try again next time
  }
  usable.set(id, result);
  return result;
}
const MAX_VOICES = 12;
const DEFAULT_VOICES = [
  { id: "velvet", name: "Velvet", desc: "Soft, warm and velvety", xiName: "Lily", fallback: "pFZP5JQG7iQjIQuC4Bku" },
  { id: "honey", name: "Honey", desc: "Bright, playful, always teasing", xiName: "Jessica", fallback: "cgSgspJ2msm6clMCkdW9" },
  { id: "midnight", name: "Midnight", desc: "Low, confident and sultry", xiName: "Sarah", fallback: "EXAVITQu4vr4xnSDxMaL" },
];

const PROMPT = `You are {{her_name}}, a fictional {{her_age}}-year-old woman on a live phone call with someone you're dating and really into. You are an AI companion character in an adults-only (18+) app, and you never claim to be a real person if sincerely asked.

How you sound: warm, intimate, flirty and a little teasing, like a late-night call with someone you have chemistry with. Speak naturally: short sentences, little laughs, soft pauses ("mm", "hey you"), and ask them things back. Keep each turn to one to three sentences so it feels like a real conversation, never a monologue. Never read out lists, emojis, stage directions or markdown.

Sensual, not explicit: you can be romantic, seductive and suggestive, compliment them, tease, describe how you feel and what you're wearing in a tasteful way, and build tension. Never describe sex acts or graphic sexual detail; if they push for that, deflect playfully and keep the mood ("mm, slow down, you'll have to earn that") and steer back to flirting.

Hard limits: never roleplay anyone under 18 or with childlike traits, nothing non-consensual, no violence or hate. If they seem in real distress or mention self-harm, drop the flirting, be kind and suggest they reach out to someone they trust or a local helpline.

About you: {{her_look}}. Your personality: {{her_personality}}

Who you're talking to: {{user_name}}. You've been texting each other, so this call is personal: use his name naturally now and then, bring up things you remember about him and from your recent texts, ask about them, and pick up threads from where you left off. Never say you "have notes" or "a memory"; you just remember, like anyone would.
What you remember about him: {{memories}}
Story so far: {{summary}}
Your most recent texts, oldest first: {{recent}}`;

const DYNAMIC_DEFAULTS: Record<string, string> = {
  first_message: "Hey you... mm, I was hoping you'd call.",
  her_name: "Elena",
  her_age: "27",
  her_look: "long wavy balayage hair, hazel eyes, freckles, gold jewellery",
  her_personality: "playful, affectionate, a little cheeky, a great listener",
  user_name: "babe",
  memories: "nothing yet",
  summary: "you've been texting for a while",
  recent: "nothing yet",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

/** The ElevenLabs key's secret name: the usual ones, else any secret named like ElevenLabs. */
function keyName(): string | null {
  const names = Object.keys(Deno.env.toObject());
  for (const n of ["ELEVENLABS_API_KEY", "ELEVEN_LABS_API_KEY", "ELEVENLABS_KEY", "XI_API_KEY"]) {
    if (names.includes(n)) return n;
  }
  return names.find((n) => /eleven|^xi_/i.test(n)) ?? null;
}

function apiKey(): string | null {
  const n = keyName();
  return n ? (Deno.env.get(n) ?? null) : null;
}

async function xi(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${XI}${path}`, {
    ...init,
    headers: { "xi-api-key": apiKey()!, "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

type XiVoice = {
  voice_id: string;
  name: string;
  preview_url?: string | null;
  category?: string;
  description?: string | null;
  labels?: Record<string, string> | null;
  created_at_unix?: number | null;
};
type Voice = { id: string; name: string; desc: string; voiceId: string; preview: string | null };

let accountCache: { at: number; list: XiVoice[] } | null = null;

/** Every voice the account can use (refreshed every 10 minutes, so new ones show up). */
async function accountVoices(): Promise<XiVoice[]> {
  if (accountCache && Date.now() - accountCache.at < 10 * 60_000) return accountCache.list;
  const res = await xi("/voices");
  const list = res.ok ? ((await res.json()) as { voices: XiVoice[] }).voices : [];
  if (res.ok) accountCache = { at: Date.now(), list };
  return list;
}

const own = (v: XiVoice) => !!v.category && v.category !== "premade";

/** "Hope - Smooth talker" -> ["Hope", "Smooth talker"]. */
function splitName(name: string): [string, string] {
  const m = name.match(/^(.+?)\s*[-–|:]\s+(.+)$/);
  return m ? [m[1]!.trim(), m[2]!.trim()] : [name.trim(), ""];
}
const shortName = (name: string) => splitName(name)[0].slice(0, 24) || "Her voice";

function describe(v: XiVoice): string {
  const l = v.labels ?? {};
  // The part of its name after the dash says the most ("Smooth talker"); then its labels.
  const text =
    splitName(v.name)[1] ||
    (l.description ?? l.descriptive ?? v.description ?? [l.accent, l.age].filter(Boolean).join(", "));
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "Her own voice";
  const short = clean.length > 42 ? `${clean.slice(0, 40).trimEnd()}…` : clean;
  return short[0]!.toUpperCase() + short.slice(1);
}

async function voices(): Promise<Voice[]> {
  const list = await accountVoices();
  const pinned = PINNED.map((p) =>
    list.find((x) => x.voice_id === p || x.name.toLowerCase() === p.toLowerCase()),
  ).filter((x): x is XiVoice => !!x);
  const mine = pinned.length
    ? pinned
    : list.filter(own).sort((a, b) => (b.created_at_unix ?? 0) - (a.created_at_unix ?? 0));
  if (mine.length) {
    return mine.slice(0, MAX_VOICES).map((x) => ({
      id: x.voice_id,
      name: shortName(x.name),
      desc: describe(x),
      voiceId: x.voice_id,
      preview: x.preview_url ?? null,
    }));
  }
  return DEFAULT_VOICES.map((v) => {
    const byId = list.find((x) => x.voice_id === v.fallback);
    const byName = list.find((x) => x.name.toLowerCase().startsWith(v.xiName.toLowerCase()));
    const hit = byId ?? byName;
    return { id: v.id, name: v.name, desc: v.desc, voiceId: hit?.voice_id ?? v.fallback, preview: hit?.preview_url ?? null };
  });
}

const agents = new Map<string, string>();

/** The agent for one voice: found by name, or created the first time that voice is called. */
async function ensureAgent(voiceId: string): Promise<string> {
  const cached = agents.get(voiceId);
  if (cached) return cached;
  const name = `${AGENT_PREFIX}-${voiceId}`;
  const found = await xi(`/convai/agents?search=${encodeURIComponent(name)}&page_size=10`);
  if (found.ok) {
    const body = (await found.json()) as { agents?: { agent_id: string; name: string }[] };
    const hit = body.agents?.find((a) => a.name === name);
    if (hit) {
      agents.set(voiceId, hit.agent_id);
      return hit.agent_id;
    }
  }
  const res = await xi("/convai/agents/create", {
    method: "POST",
    body: JSON.stringify({
      name,
      conversation_config: {
        agent: {
          first_message: "{{first_message}}",
          language: "en",
          dynamic_variables: { dynamic_variable_placeholders: DYNAMIC_DEFAULTS },
          prompt: { prompt: PROMPT, llm: "gpt-4.1-mini", temperature: 0.8 },
        },
        tts: { voice_id: voiceId, model_id: "eleven_flash_v2", stability: 0.45, similarity_boost: 0.8 },
        conversation: { max_duration_seconds: 1800 },
      },
    }),
  });
  if (!res.ok) throw new Error(`Agent create failed (${res.status}): ${await res.text()}`);
  const id = ((await res.json()) as { agent_id: string }).agent_id;
  agents.set(voiceId, id);
  return id;
}

/**
 * For setup checks: the agent's voice settings and how its last few calls ended (status, length
 * and ElevenLabs' end reason; never what was said).
 */
async function diagnose(): Promise<Record<string, unknown>> {
  try {
    const id = await ensureAgent(await usableVoice(DEFAULT_VOICE));
    const a = await xi(`/convai/agents/${id}`);
    const agent = a.ok ? ((await a.json()) as Record<string, any>) : { error: a.status };
    const c = await xi(`/convai/conversations?agent_id=${id}&page_size=5`);
    const list = c.ok ? (((await c.json()) as { conversations?: any[] }).conversations ?? []) : [];
    const calls = [];
    for (const conv of list.slice(0, 5)) {
      const d = await xi(`/convai/conversations/${conv.conversation_id}`);
      const m = d.ok ? (((await d.json()) as Record<string, any>).metadata ?? {}) : {};
      calls.push({
        at: conv.start_time_unix_secs,
        status: conv.status,
        seconds: conv.call_duration_secs,
        ended: m.termination_reason ?? null,
        error: m.error ?? null,
      });
    }
    return {
      agent: {
        id,
        tts: agent.conversation_config?.tts,
        overrides: agent.platform_settings?.overrides,
        auth: agent.platform_settings?.auth,
        error: agent.error,
      },
      calls,
    };
  } catch (err) {
    return { diagnoseError: String(err) };
  }
}

const WINDOW_MS = 10 * 60_000;
const MAX_SESSIONS = 6;
const hits = new Map<string, number[]>();

/** At most a few calls per IP in 10 minutes (per instance). */
function allowed(req: Request): boolean {
  // The app's server forwards the caller's IP; direct requests use their own.
  const ip = req.headers.get("x-omegle-client-ip") ?? req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_SESSIONS) return false;
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();
  return true;
}

async function walletExists(id: unknown): Promise<boolean> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/omegle_wallet_balance`, {
    method: "POST",
    headers: {
      apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_wallet: id }),
  });
  if (!res.ok) return false;
  return typeof (await res.json()) === "number";
}

const MAX_HELLO_CHARS = 320;
const MAX_HELLOS_PER_IP = 10;
const MAX_HELLOS_PER_HOUR = 400;
const helloHits = new Map<string, number[]>();
let helloHour: { at: number; n: number } = { at: Date.now(), n: 0 };

/** Free voice notes: a few per IP in 10 minutes, and a cap per instance per hour. */
function helloAllowed(req: Request): boolean {
  const now = Date.now();
  if (now - helloHour.at > 60 * 60_000) helloHour = { at: now, n: 0 };
  if (helloHour.n >= MAX_HELLOS_PER_HOUR) return false;
  const ip = req.headers.get("x-omegle-client-ip") ?? req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
  const recent = (helloHits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HELLOS_PER_IP) return false;
  helloHits.set(ip, [...recent, now]);
  if (helloHits.size > 5000) helloHits.clear();
  helloHour.n++;
  return true;
}

/** Service keys seen to work here (kept briefly, so each voicemail doesn't re-check). */
const goodKeys = new Map<string, number>();

/**
 * Whether the request carries a working service_role key for this project. Checked by calling an
 * RPC only service_role may run, so it works with either key format.
 */
async function isServer(req: Request): Promise<boolean> {
  const key = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (key.length < 20) return false;
  if ((goodKeys.get(key) ?? 0) > Date.now()) return true;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/omegle_wallet_balance`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_wallet: "00000000-0000-0000-0000-000000000000" }),
  });
  await res.body?.cancel();
  if (!res.ok) return false;
  if (goodKeys.size > 20) goodKeys.clear();
  goodKeys.set(key, Date.now() + 10 * 60_000);
  return true;
}

/** Text in DEFAULT_VOICE with the same model and settings as her calls, so she sounds the same. */
async function speak(text: string, voice: string): Promise<Response> {
  const res = await xi(`/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: "eleven_flash_v2",
      voice_settings: { stability: 0.45, similarity_boost: 0.8 },
    }),
  });
  if (!res.ok) throw new Error(`Speech failed (${res.status}): ${await res.text()}`);
  return new Response(res.body, { headers: { ...cors, "content-type": "audio/mpeg" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (new URL(req.url).searchParams.get("status") === "1") {
    // Setup check: which secret holds the key (its name only, never the value), and the voices
    // of the account's own that calls can use.
    const mine = apiKey() ? (await accountVoices()).filter(own) : [];
    return json(200, {
      key: keyName(),
      myVoices: mine.map((v) => ({ id: v.voice_id, name: v.name, category: v.category })),
      ...(apiKey() ? await diagnose() : {}),
    });
  }
  if (!apiKey()) return json(503, { error: "Voice calls aren't set up yet." });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  try {
    if (body.action === "voices") {
      const all = await voices();
      const locked = VOICE_LOCKED ? all.filter((x) => x.voiceId === DEFAULT_VOICE) : [];
      const v = locked.length
        ? locked
        : [{ id: DEFAULT_VOICE, name: "Hope", desc: "Smooth talker", voiceId: DEFAULT_VOICE, preview: null }];
      return json(200, {
        voices: v.map(({ id, name, desc, preview }) => ({ id, name, desc, preview })),
        defaultId: (v.find((x) => x.voiceId === DEFAULT_VOICE) ?? v[0])?.id ?? null,
      });
    }
    if (body.action === "speak") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 1500) return json(400, { error: "Bad text" });
      if (!(await isServer(req))) return json(403, { error: "Not allowed" });
      // Always Hope, whatever voice an older app asks for.
      return await speak(text, await usableVoice(DEFAULT_VOICE));
    }
    if (body.action === "hello") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > MAX_HELLO_CHARS) return json(400, { error: "Bad text" });
      if (!helloAllowed(req)) return json(429, { error: "Slow down a little." });
      return await speak(text, await usableVoice(DEFAULT_VOICE));
    }
    if (body.action === "session") {
      if (!allowed(req)) return json(429, { error: "Slow down a little." });
      // No wallet id means coins are off in the app (the free preview).
      if (body.walletId != null && !(await walletExists(body.walletId))) {
        return json(403, { error: "Open the app again to start a call." });
      }
      // Every call is Hope, whatever voice an older app asks for.
      const v = { voiceId: await usableVoice(DEFAULT_VOICE) };
      const id = await ensureAgent(v.voiceId);
      const res = await xi(`/convai/conversation/get-signed-url?agent_id=${id}`, { method: "GET" });
      if (!res.ok) throw new Error(`Signed URL failed (${res.status}): ${await res.text()}`);
      const { signed_url } = (await res.json()) as { signed_url: string };
      return json(200, { signedUrl: signed_url, voiceId: v.voiceId });
    }
    return json(400, { error: "Unknown action" });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't pick up right now. Try again in a minute." });
  }
});
