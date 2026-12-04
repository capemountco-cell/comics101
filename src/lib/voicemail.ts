// Voicemails: after your first call she starts leaving you voicemails now and then. The first
// arrives 12 hours after that call, the rest at random gaps. They're scheduled on the device and
// delivered when the app is open (one that came due while it was closed shows up, backdated).
// Each is locked until you pay to listen; her words are only recorded then, and kept on the
// device so replays are free.
// She leaves 3 at most. Buying coins unlocks 2 more (5 in all), and then she stops.

export const FIRST_VOICEMAIL_MS = 12 * 60 * 60 * 1000;
export const MIN_GAP_MS = 10 * 60 * 60 * 1000;
export const MAX_GAP_MS = 30 * 60 * 60 * 1000;
/** At most this many arrive at once after a long time away, so the list doesn't flood. */
export const MAX_CATCH_UP = 3;
/** How many she leaves before you buy coins. */
export const FREE_VOICEMAILS = 3;
/** How many more she leaves after you buy coins. */
export const BONUS_VOICEMAILS = 2;

export type Voicemail = {
  id: string;
  /** When she left it (ms). */
  at: number;
  /** Its length in seconds (an estimate until it's unlocked). */
  seconds: number;
  /** Set once unlocked: the stored audio and what she said. */
  audioId?: string;
  transcript?: string;
  heard?: boolean;
};

export type VoicemailState = {
  /** When your first call ended; nothing is scheduled before that. */
  firstCallAt: number | null;
  /** When the next voicemail arrives. */
  nextAt: number | null;
  items: Voicemail[];
  /** You bought coins, which unlocks her extra voicemails. */
  bonus?: boolean;
};

export const EMPTY_VOICEMAILS: VoicemailState = { firstCallAt: null, nextAt: null, items: [] };

/** How many she'll leave in all. */
export const voicemailLimit = (s: VoicemailState) =>
  FREE_VOICEMAILS + (s.bonus ? BONUS_VOICEMAILS : 0);

/** She's left all her free ones, and buying coins would get 2 more. */
export const bonusAvailable = (s: VoicemailState) => !s.bonus && s.items.length >= FREE_VOICEMAILS;

const gap = (rand: () => number) => MIN_GAP_MS + Math.floor(rand() * (MAX_GAP_MS - MIN_GAP_MS));

/** After a call: the first one starts the clock (12 hours). Later calls change nothing. */
export function afterCall(s: VoicemailState, now: number): VoicemailState {
  if (s.firstCallAt !== null) return s;
  return { ...s, firstCallAt: now, nextAt: now + FIRST_VOICEMAIL_MS };
}

/**
 * After you buy coins: unlocks her 2 extra voicemails. If she'd already left all her free ones,
 * the next one comes after a random gap (as do the rest).
 */
export function afterPurchase(
  s: VoicemailState,
  now: number,
  rand: () => number = Math.random,
): VoicemailState {
  if (s.bonus) return s;
  const next = { ...s, bonus: true };
  if (s.firstCallAt !== null && s.nextAt === null) next.nextAt = now + gap(rand);
  return next;
}

/** Adds the voicemails that have come due by `now`. Returns the new state and how many arrived. */
export function deliverDue(
  s: VoicemailState,
  now: number,
  rand: () => number = Math.random,
  newId: () => string = () => crypto.randomUUID(),
): { state: VoicemailState; added: number } {
  if (s.nextAt === null || s.nextAt > now) return { state: s, added: 0 };
  const limit = voicemailLimit(s);
  const items = [...s.items];
  let nextAt: number | null = s.nextAt;
  let added = 0;
  while (nextAt !== null && nextAt <= now && added < MAX_CATCH_UP && items.length < limit) {
    items.push({ id: newId(), at: nextAt, seconds: 14 + Math.floor(rand() * 24) });
    added++;
    nextAt += gap(rand);
  }
  // All of them left: nothing more is scheduled (buying coins schedules the extra ones).
  if (items.length >= limit) nextAt = null;
  // Away for days: skip ahead rather than queueing a backlog.
  else if (nextAt !== null && nextAt <= now) nextAt = now + gap(rand);
  return { state: { ...s, items, nextAt }, added };
}

/** Rough spoken length of a transcript, in seconds. */
export const spokenSeconds = (text: string) =>
  Math.max(4, Math.round(text.split(/\s+/).filter(Boolean).length / 2.6) + 2);

/** "Tuesday evening", for her to say when she called. */
export function whenLabel(at: number): string {
  const d = new Date(at);
  const day = d.toLocaleDateString("en-US", { weekday: "long" });
  const h = d.getHours();
  const part =
    h < 5
      ? "late at night"
      : h < 12
        ? "morning"
        : h < 17
          ? "afternoon"
          : h < 22
            ? "evening"
            : "night";
  return part === "late at night" ? `${day}, late at night` : `${day} ${part}`;
}

/** "Today 9:41 PM", "Yesterday", "Mon", or a date, like a phone's voicemail list. */
export function listTime(at: number, now: number): string {
  const d = new Date(at);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  if (at >= startOfToday)
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (at >= startOfToday - day) return "Yesterday";
  if (at >= startOfToday - 6 * day) return d.toLocaleDateString("en-US", { weekday: "long" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
