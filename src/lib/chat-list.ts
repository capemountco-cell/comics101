// The chats on this device: the main chat plus one per Discover match.
import { character } from "./character";
import { imageSrc } from "./image-src";
import { MAIN_CHAT, peekChat, type StoredMessage } from "./device";
import { likedCards, MAIN_CARD } from "./discover-store";
import { DEFAULT_PERSONA, type Persona } from "./persona";

export type ChatRow = {
  id: string;
  persona: Persona;
  portrait: string;
  voice?: string;
  last: StoredMessage | null;
};

const src = imageSrc;

export async function listChats(): Promise<ChatRow[]> {
  const main = await peekChat(MAIN_CHAT);
  const rows: ChatRow[] = [
    {
      id: MAIN_CHAT,
      persona: main.custom?.persona ?? DEFAULT_PERSONA,
      portrait: src(main.custom?.portraits[0] ?? character.referencePhotos[0]!),
      ...(main.custom?.voice ? { voice: main.custom.voice } : {}),
      last: main.last,
    },
  ];
  for (const c of await likedCards()) {
    if (c.id === MAIN_CARD) continue;
    const peek = await peekChat(c.id);
    rows.push({
      id: c.id,
      persona: c.persona,
      portrait: c.portrait ? src(c.portrait) : "",
      voice: c.voice,
      last: peek.last,
    });
  }
  // Newest conversation first; matches you haven't opened yet after them.
  return rows.sort((a, b) => (b.last?.createdAt ?? 0) - (a.last?.createdAt ?? 0));
}

export function preview(m: StoredMessage | null): string {
  if (!m) return "New match · say hi 👋";
  if (m.photoId) return m.role === "user" ? "You: 📷 Photo" : "📷 Photo";
  if (m.audioId) return "🎙️ Voice note";
  const call = callLength(m);
  if (call) return `📞 Voice call · ${call}`;
  const text = m.content.replace(/\[[^\]]*\]/g, "").trim() || m.content;
  return m.role === "user" ? `You: ${text}` : text;
}

/** A call line in the chat ("📞 Voice call · 0:51 · …"): just its length, never anything else. */
export function callLength(m: StoredMessage | null): string | null {
  if (!m || m.role !== "assistant") return null;
  return m.content.match(/^📞 Voice call · (\d+:\d\d)/u)?.[1] ?? null;
}

/** The line under her name on the Calls tab. */
export function lastCall(m: StoredMessage | null): string {
  const call = callLength(m);
  return call ? `Last call · ${call}` : "Tap to call";
}

export function when(ts: number | undefined): string {
  if (!ts) return "";
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString())
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ---------- unread ----------
// When each chat was last on screen, so the Chats tab can mark messages she sent since.

const SEEN_KEY = "elena.chatSeen";

function seenTimes(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/** Records that a chat is on screen now. */
export function markChatSeen(id: string): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seenTimes(), [id]: Date.now() }));
  } catch {
    // ignore
  }
}

/** True when her latest message arrived after you last looked at the chat. */
export function isUnread(r: Pick<ChatRow, "id" | "last">, seen = seenTimes()): boolean {
  const at = seen[r.id];
  return !!r.last && r.last.role === "assistant" && at !== undefined && r.last.createdAt > at;
}
