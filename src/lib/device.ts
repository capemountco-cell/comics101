// Everything the app remembers lives on this device: the age check in localStorage,
// and messages, photos, memories and the running summary in IndexedDB.
// Nothing is stored on the server.
import type { Memory, Turn } from "./companion";

export type Profile = { name: string | null; birthdate: string; confirmedAt: string };

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  photoId?: string;
  createdAt: number;
  summarized?: boolean;
};
export type StoredPhoto = { id: string; blob: Blob; caption: string; createdAt: number };
export type StoredMemory = Memory & { id: string; createdAt: number };

const PROFILE_KEY = "elena.profile";
const DB_NAME = "elena";
const DB_VERSION = 1;

// ---------- profile (age check) ----------

export function loadProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // Private mode or storage blocked: the session still works until the tab closes.
  }
}

// ---------- IndexedDB ----------

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("messages")) {
        d.createObjectStore("messages", { keyPath: "id" }).createIndex("createdAt", "createdAt");
      }
      if (!d.objectStoreNames.contains("photos")) d.createObjectStore("photos", { keyPath: "id" });
      if (!d.objectStoreNames.contains("memories"))
        d.createObjectStore("memories", { keyPath: "id" });
      if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

type StoreName = "messages" | "photos" | "memories" | "meta";

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function all<T>(store: StoreName): Promise<T[]> {
  const d = await db();
  return done(d.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
}

async function put(store: StoreName, ...values: unknown[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, "readwrite");
  for (const v of values) tx.objectStore(store).put(v);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Asks the browser not to clear this site's storage when space runs low. */
export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Not supported: fine.
  }
}

// ---------- messages ----------

export async function loadMessages(): Promise<StoredMessage[]> {
  const rows = await all<StoredMessage>("messages");
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function addMessage(
  m: Omit<StoredMessage, "id" | "createdAt">,
): Promise<StoredMessage> {
  const row: StoredMessage = { ...m, id: newId(), createdAt: Date.now() };
  await put("messages", row);
  return row;
}

// ---------- photos ----------

export async function addPhoto(blob: Blob, caption: string): Promise<StoredPhoto> {
  const row: StoredPhoto = { id: newId(), blob, caption, createdAt: Date.now() };
  await put("photos", row);
  return row;
}

export async function loadPhotos(): Promise<Map<string, StoredPhoto>> {
  return new Map((await all<StoredPhoto>("photos")).map((p) => [p.id, p]));
}

// ---------- memories ----------

export async function loadMemories(): Promise<StoredMemory[]> {
  const rows = await all<StoredMemory>("memories");
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addMemories(items: Memory[]): Promise<void> {
  if (!items.length) return;
  const now = Date.now();
  await put("memories", ...items.map((m, i) => ({ ...m, id: newId(), createdAt: now + i })));
}

export async function forgetMemory(id: string): Promise<void> {
  const d = await db();
  await done(d.transaction("memories", "readwrite").objectStore("memories").delete(id));
}

// ---------- summary ----------

export async function loadSummary(): Promise<string> {
  const d = await db();
  const row = await done(
    d.transaction("meta").objectStore("meta").get("summary") as IDBRequest<
      { key: string; value: string } | undefined
    >,
  );
  return row?.value ?? "";
}

export async function saveSummary(text: string, summarizedIds: string[]): Promise<void> {
  await put("meta", { key: "summary", value: text });
  const msgs = await loadMessages();
  const ids = new Set(summarizedIds);
  await put(
    "messages",
    ...msgs.filter((m) => ids.has(m.id)).map((m) => ({ ...m, summarized: true })),
  );
}

// ---------- context for the next request ----------

/** Messages always sent word for word. Older ones get folded into the summary. */
export const RECENT_WINDOW = 30;
const SUMMARIZE_AT = 20;

export function toTurn(m: StoredMessage): Turn {
  return { role: m.role, content: m.content };
}

/** Picks the recent history to send and any older messages due for summarizing. */
export function buildContext(messages: StoredMessage[]): {
  history: Turn[];
  toSummarize: StoredMessage[];
} {
  const recent = messages.slice(-RECENT_WINDOW);
  const older = messages.slice(0, -RECENT_WINDOW).filter((m) => !m.summarized);
  return {
    history: recent.map(toTurn),
    toSummarize: older.length >= SUMMARIZE_AT ? older.slice(0, 60) : [],
  };
}

// ---------- backup, restore, erase ----------

type Backup = {
  app: "elena";
  version: 1;
  profile: Profile | null;
  summary: string;
  messages: StoredMessage[];
  memories: StoredMemory[];
  photos: { id: string; caption: string; createdAt: number; dataUrl: string }[];
};

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function exportBackup(): Promise<Blob> {
  const photos = await all<StoredPhoto>("photos");
  const backup: Backup = {
    app: "elena",
    version: 1,
    profile: loadProfile(),
    summary: await loadSummary(),
    messages: await loadMessages(),
    memories: await loadMemories(),
    photos: await Promise.all(
      photos.map(async (p) => ({
        id: p.id,
        caption: p.caption,
        createdAt: p.createdAt,
        dataUrl: await blobToDataUrl(p.blob),
      })),
    ),
  };
  return new Blob([JSON.stringify(backup)], { type: "application/json" });
}

export async function importBackup(file: File): Promise<void> {
  const data = JSON.parse(await file.text()) as Backup;
  if (data.app !== "elena" || data.version !== 1)
    throw new Error("That isn't an Elena backup file.");
  await eraseConversation();
  if (data.profile) saveProfile(data.profile);
  if (data.messages.length) await put("messages", ...data.messages);
  if (data.memories.length) await put("memories", ...data.memories);
  await put("meta", { key: "summary", value: data.summary ?? "" });
  for (const p of data.photos) {
    const blob = await (await fetch(p.dataUrl)).blob();
    await put("photos", { id: p.id, caption: p.caption, createdAt: p.createdAt, blob });
  }
}

async function eraseConversation(): Promise<void> {
  const d = await db();
  const stores: StoreName[] = ["messages", "photos", "memories", "meta"];
  const tx = d.transaction(stores, "readwrite");
  for (const s of stores) tx.objectStore(s).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Deletes everything on this device, including the age check. */
export async function eraseEverything(): Promise<void> {
  await eraseConversation();
  try {
    localStorage.removeItem(PROFILE_KEY);
  } catch {
    // ignore
  }
}

/** Saves her first message once, even if called twice (e.g. React strict mode). */
export async function ensureOpener(text: string): Promise<StoredMessage> {
  const row: StoredMessage = { id: "opener", role: "assistant", content: text, createdAt: 0 };
  await put("messages", row);
  return row;
}
