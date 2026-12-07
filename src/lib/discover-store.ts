// The Discover deck on this device (IndexedDB "elena-discover"). Only AI-made content is kept
// here: each woman's look, portrait, blurb, profile photos and hello. Chats with matches live
// in their own encrypted vaults (lib/device).
import { BATCH_SIZE, type DeckFilters, type ProfilePhotoKind, buildDeck } from "./discover";
import type { Persona } from "./persona";

export type Card = {
  id: string;
  /** Her place in the deck (card 1 is the main chat, kept apart). */
  order: number;
  persona: Persona;
  voice: string;
  portrait?: string;
  sig?: string;
  blurb?: string;
  photos?: Partial<Record<ProfilePhotoKind, string>>;
  hello?: { base64: string; transcript: string };
  status: "new" | "liked" | "passed";
  decidedAt?: number;
};

type DeckMeta = { key: "deck"; seed: number; filters: DeckFilters; main?: Card["status"] };

const DB = "elena-discover";

/** Card 1's id: the main chat's woman (her photos are kept here too). */
export const MAIN_CARD = "main";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("cards", { keyPath: "id" });
      req.result.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  store: "cards" | "meta",
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const d = await db();
  try {
    return await done(fn(d.transaction(store, mode).objectStore(store)));
  } finally {
    d.close();
  }
}

export const saveCard = (c: Card) => withStore("cards", "readwrite", (s) => s.put(c));
export const getCard = (id: string) =>
  withStore<Card | undefined>(
    "cards",
    "readonly",
    (s) => s.get(id) as IDBRequest<Card | undefined>,
  );
const allCards = () =>
  withStore<Card[]>("cards", "readonly", (s) => s.getAll() as IDBRequest<Card[]>);
const getMeta = () =>
  withStore<DeckMeta | undefined>(
    "meta",
    "readonly",
    (s) => s.get("deck") as IDBRequest<DeckMeta | undefined>,
  );
const putMeta = (m: DeckMeta) => withStore("meta", "readwrite", (s) => s.put(m));

/** The current deck: the faces dealt so far, plus what you decided on card 1. */
export async function loadDeck(): Promise<{ meta: DeckMeta; cards: Card[] }> {
  let meta = await getMeta();
  if (!meta) return newDeck({});
  const prefix = `${meta.seed.toString(36)}-`;
  const cards = (await allCards())
    .filter((c) => c.id.startsWith(prefix))
    .sort((a, b) => a.order - b.order);
  if (cards.length < BATCH_SIZE) return newDeck(meta.filters);
  meta = { ...meta };
  return { meta, cards };
}

/**
 * Deals a new deck. Women you liked stay (they're your matches); the rest of the old deck goes.
 */
export async function newDeck(filters: DeckFilters): Promise<{ meta: DeckMeta; cards: Card[] }> {
  const old = await allCards();
  const d = await db();
  try {
    const tx = d.transaction("cards", "readwrite");
    for (const c of old)
      if (c.status !== "liked" && c.id !== MAIN_CARD) tx.objectStore("cards").delete(c.id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    d.close();
  }
  const seed = (crypto.getRandomValues(new Uint32Array(1))[0]! % 2_000_000_000) + 1;
  const meta: DeckMeta = { key: "deck", seed, filters, main: "new" };
  const cards: Card[] = buildDeck(seed, filters).map((w, i) => ({
    ...w,
    order: i + 2,
    status: "new",
  }));
  for (const c of cards) await saveCard(c);
  await putMeta(meta);
  return { meta, cards };
}

/** Deals the next 11 faces of this deck (Discover never runs out). */
export async function dealMore(cards: Card[]): Promise<Card[]> {
  const meta = await getMeta();
  if (!meta) return [];
  const prefix = `${meta.seed.toString(36)}-`;
  const nums = cards
    .filter((c) => c.id.startsWith(prefix))
    .map((c) => Number(c.id.slice(prefix.length)))
    .filter((n) => Number.isFinite(n));
  const from = Math.max(0, ...nums) + 1;
  const taken = cards.map((c) => c.persona.name);
  const fresh: Card[] = buildDeck(meta.seed, meta.filters, "", from, taken).map((w, i) => ({
    ...w,
    order: from + i + 1,
    status: "new",
  }));
  for (const c of fresh) await saveCard(c);
  return fresh;
}

/** Forgets all but the last few women you passed on, so an endless deck doesn't fill the phone. */
export async function prunePassed(cards: Card[], keep = 10): Promise<string[]> {
  const old = cards
    .filter((c) => c.status === "passed" && c.id !== MAIN_CARD)
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
    .slice(keep)
    .map((c) => c.id);
  for (const id of old) await forgetCard(id);
  return old;
}

export const setMainStatus = async (status: Card["status"]) => {
  const m = await getMeta();
  if (m) await putMeta({ ...m, main: status });
};

/** Every woman you've liked, newest first (your matches). */
export async function likedCards(): Promise<Card[]> {
  return (await allCards())
    .filter((c) => c.status === "liked")
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0));
}

export async function forgetCard(id: string): Promise<void> {
  await withStore("cards", "readwrite", (s) => s.delete(id));
}
