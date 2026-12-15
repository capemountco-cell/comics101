// Browser side of /api/discover (see server/discover-endpoint).
import { drainSSE } from "./companion";
import type { ProfilePhotoKind } from "./discover";
import type { Persona } from "./persona";
import { personaCity, styleHash } from "./persona-style";
import { walletId } from "./wallet-client";

/** Safari's "Load failed" (and other browsers' wording) for a request that dropped mid-way. */
const DROPPED = /load failed|failed to fetch|networkerror|network connection was lost|aborted/i;
const DROPPED_MESSAGE = "The connection dropped. Trying again…";

/** Turns a browser's raw network error into words for people. */
export function friendlyError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(DROPPED.test(message) ? DROPPED_MESSAGE : message);
}

async function streamResult<T>(body: Record<string, unknown>): Promise<T> {
  try {
    return await streamOnce<T>(body);
  } catch (err) {
    throw friendlyError(err);
  }
}

async function streamOnce<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/discover", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, walletId: walletId() }),
  });
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? "Couldn't reach her right now.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = drainSSE(buffer);
    buffer = rest;
    for (const e of events) {
      const parsed = JSON.parse(e) as { type: string; message?: string } & T;
      if (parsed.type === "error") throw new Error(parsed.message ?? "Something went wrong.");
      return parsed;
    }
  }
  throw new Error("The connection dropped. Try again.");
}

export const fetchCard = (persona: Persona) =>
  streamResult<{ portrait: string; sig: string; blurb: string }>({ action: "card", persona });

export const fetchProfilePhoto = (
  persona: Persona,
  kind: ProfilePhotoKind,
  from: { portrait: string; sig: string } | { references: string[] },
) => streamResult<{ image: string }>({ action: "photo", persona, kind, ...from });

export async function fetchHello(
  persona: Persona,
  voice: string | undefined,
): Promise<{ base64: string; transcript: string }> {
  const res = await fetch("/api/discover", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "hello", persona, voice, walletId: walletId() }),
  }).catch((err: unknown) => {
    throw friendlyError(err);
  });
  const body = (await res.json().catch(() => ({}))) as {
    base64?: string;
    transcript?: string;
    error?: string;
  };
  if (!res.ok || !body.base64)
    throw new Error(body.error ?? "Her voice note won't play right now.");
  return { base64: body.base64, transcript: body.transcript ?? "" };
}

/**
 * Her first message once you match: in her personality's voice, picked per woman (most name
 * her city) so two matches of the same personality rarely open the same way. The iOS app
 * (Discover.opener) has the same lines and the same pick.
 */
export function matchOpener(p: Persona): string {
  const city = personaCity(p);
  const lines: Record<string, string[]> = {
    flirty: [
      `well hello you 😏 I'm ${p.name}. I was hoping you'd swipe right… so what gave it away, my smile?`,
      `ok you have my attention 😏 ${p.name}, ${city}. your move, what are you up to tonight?`,
      `finally 😌 I'm ${p.name}. I've been waiting for someone worth messaging in ${city}. is that you?`,
      `hey trouble 😘 ${p.name} here. say something that makes me glad I liked you back`,
    ],
    sweet: [
      `hiii, I'm ${p.name} 😊 you liked me and honestly it made my day. how's yours going?`,
      `hi! ${p.name} here 🌸 it's a cosy night in ${city} and you just made it better. how are you?`,
      `aww a match 🥰 I'm ${p.name}. tell me one good thing that happened to you today?`,
      `hey you 😊 I'm ${p.name} from ${city}. I'm so glad we matched, what's your name?`,
    ],
    bold: [
      `${p.name} here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉`,
      `I'm ${p.name}, I live in ${city} and I don't do boring small talk 😉 what's the most spontaneous thing you've done?`,
      `ok, ${p.name} here 🔥 I liked you first in my head. so, are you as fun as your photos suggest?`,
      `${p.name}. ${city}. zero patience for 'hey' 😏 give me your best line`,
    ],
    shy: [
      `hi… I'm ${p.name} 🙈 I don't usually message first but you seemed nice. how are you?`,
      `um hi 🙈 ${p.name} here. I almost didn't send this… how's your day?`,
      `hey… I'm ${p.name}, from ${city} ☺️ I'm better at listening than talking, so tell me about you?`,
      `hi 🙈 I'm ${p.name}. sorry if I'm a bit quiet at first. what are you doing right now?`,
    ],
    witty: [
      `so you liked my profile. bold move 😌 I'm ${p.name}. impress me with your best opening line`,
      `${p.name} here 😌 statistically one of us had to message first. lucky you, it's me`,
      `I'm ${p.name}, ${city}'s most qualified judge of first messages 🧐 go on, I'm grading`,
      `hi, I'm ${p.name} 😌 rate my profile out of 10, and be honest, I'll know`,
    ],
  };
  const options = lines[p.personality] ?? lines["flirty"]!;
  const id = [p.name, p.age, p.ethnicity, p.hairColor, p.hairStyle, p.body, p.eyes]
    .join("|")
    .toLowerCase();
  return options[styleHash(`opener:${id}`) % options.length]!;
}

/** The one opener each personality used to have, so older chats can get their own. */
export function legacyMatchOpener(p: Persona): string {
  const first: Record<string, string> = {
    flirty: `well hello you 😏 I'm ${p.name}. I was hoping you'd swipe right… so what gave it away, my smile?`,
    sweet: `hiii, I'm ${p.name} 😊 you liked me and honestly it made my day. how's yours going?`,
    bold: `${p.name} here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉`,
    shy: `hi… I'm ${p.name} 🙈 I don't usually message first but you seemed nice. how are you?`,
    witty: `so you liked my profile. bold move 😌 I'm ${p.name}. impress me with your best opening line`,
  };
  return first[p.personality] ?? first["flirty"]!;
}
