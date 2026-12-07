// Everything the app remembers lives on this device, split into vaults.
// - The one-tap 18+ confirmation is per device (localStorage).
// - Everyone starts in the device vault: no pattern needed. Its key is random and kept on
//   the device, so it opens automatically.
// - Optionally, each drawn pattern opens its own private vault: a separate IndexedDB
//   database whose records (messages, photos, memories, summary, name) are encrypted with
//   a key made from the pattern. That key lives only in memory.
import { EMPTY_VOICEMAILS, type VoicemailState } from "./voicemail";
import type { Memory, PhotoRequest, Turn } from "./companion";
import type { Persona } from "./persona";
import { open, openBytes, seal, sealBytes, type Sealed, type VaultKey } from "./vault";

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  photoId?: string;
  /** A voice note (audio kept in the photos store, which holds any media blob). */
  audioId?: string;
  createdAt: number;
  summarized?: boolean;
  /**
   * A photo made but not paid for: photoId points at its blurred preview, and the real photo
   * is here encrypted (only the server can open it, at /api/photo-unlock, for `cost` coins).
   */
  locked?: { token: string; cost: number };
};
export type StoredPhoto = { id: string; blob: Blob; caption: string; createdAt: number };
export type StoredMemory = Memory & { id: string; createdAt: number };

const AGE_KEY = "elena.adult";
const DEVICE_KEY = "elena.deviceKey";
const DEVICE_VAULT_ID = "device";
const VAULTS_KEY = "elena.vaults";
const DB_PREFIX = "elena-v-";

// ---------- age check (per device) ----------

export function ageConfirmed(): boolean {
  try {
    return localStorage.getItem(AGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function confirmAge(): void {
  try {
    localStorage.setItem(AGE_KEY, new Date().toISOString());
  } catch {
    // Storage blocked: they'll be asked again next visit.
  }
}

// ---------- vault registry and session ----------

function knownVaults(): string[] {
  try {
    return JSON.parse(localStorage.getItem(VAULTS_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function setKnownVaults(ids: string[]): void {
  try {
    localStorage.setItem(VAULTS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export const vaultExists = (id: string) => knownVaults().includes(id);

type Session = { id: string; key: CryptoKey; db: IDBDatabase };
let session: Session | null = null;

export const isUnlocked = () => session !== null;

function openDb(id: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_PREFIX + id, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of ["messages", "photos", "memories"]) d.createObjectStore(s, { keyPath: "id" });
      d.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Opens (and with `create`, registers) the vault for a derived pattern key. */
export async function unlockVault(vault: VaultKey, opts: { create: boolean }): Promise<void> {
  lockVault();
  const db = await openDb(vault.id);
  session = { id: vault.id, key: vault.key, db };
  if (vault.id !== DEVICE_VAULT_ID) await rememberOpenChat(vault);
  // Logging in or out shows the main chat.
  if (!vault.id.startsWith(MATCH_PREFIX)) setActiveChat(MAIN_CHAT);
  if (opts.create && !vaultExists(vault.id)) {
    setKnownVaults([...knownVaults(), vault.id]);
    await putMeta("createdAt", Date.now());
  }
}

/** Thrown when saved messages exist but can't be decrypted. Never silently start over. */
export class UnreadableChatError extends Error {
  constructor() {
    super("This chat's saved messages couldn't be opened on this device.");
  }
}

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// A second copy of the main chat's key in IndexedDB, in case localStorage is cleared on its own.
function keysDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("elena-keys", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys", { keyPath: "name" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readBackupKey(): Promise<string | null> {
  try {
    const db = await keysDb();
    const row = await done(
      db.transaction("keys").objectStore("keys").get(DEVICE_KEY) as IDBRequest<
        { name: string; value: string } | undefined
      >,
    );
    db.close();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

async function writeBackupKey(value: string): Promise<void> {
  try {
    const db = await keysDb();
    await done(
      db.transaction("keys", "readwrite").objectStore("keys").put({ name: DEVICE_KEY, value }),
    );
    db.close();
  } catch {
    // ignore
  }
}

// ---------- coin wallet ----------
// The wallet id is a random UUID the server issues; it is the only thing that ties coins to
// this device, so it lives in localStorage with a backup in IndexedDB (like the device key).
const WALLET_KEY = "omegle.wallet";

export async function loadWalletId(): Promise<string | null> {
  try {
    const v = localStorage.getItem(WALLET_KEY);
    if (v) return v;
  } catch {
    // fall through
  }
  try {
    const db = await keysDb();
    const row = await done(
      db.transaction("keys").objectStore("keys").get(WALLET_KEY) as IDBRequest<
        { name: string; value: string } | undefined
      >,
    );
    db.close();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function saveWalletId(id: string): Promise<void> {
  try {
    localStorage.setItem(WALLET_KEY, id);
  } catch {
    // the IndexedDB copy still works
  }
  try {
    const db = await keysDb();
    await done(
      db.transaction("keys", "readwrite").objectStore("keys").put({ name: WALLET_KEY, value: id }),
    );
    db.close();
  } catch {
    // ignore
  }
}

/** The device key: random, kept on this device, needs no pattern. Made on first use. */
async function deviceKey(): Promise<CryptoKey> {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(DEVICE_KEY);
  } catch {
    // fall through
  }
  const backup = await readBackupKey();
  stored ??= backup;

  if (!stored) {
    // No key anywhere. If messages are already saved, they belong to a lost key: don't hide them
    // behind a fresh chat; let the person decide.
    const db = await openDb(DEVICE_VAULT_ID);
    const count = await done(db.transaction("messages").objectStore("messages").count());
    db.close();
    if (count > 0) throw new UnreadableChatError();
    stored = toB64(crypto.getRandomValues(new Uint8Array(32)));
  }

  try {
    localStorage.setItem(DEVICE_KEY, stored);
  } catch {
    // Storage blocked: the IndexedDB copy still works.
  }
  if (backup !== stored) await writeBackupKey(stored);

  return crypto.subtle.importKey("raw", fromB64(stored), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Opens the main chat, which needs no pattern. */
export async function openDeviceVault(): Promise<void> {
  await unlockVault({ id: DEVICE_VAULT_ID, key: await deviceKey() }, { create: false });
}

// ---------- Discover matches ----------
// Each woman you match with on Discover gets her own chat: a vault like the main one, opened
// with the same device key. "main" is the main chat (or the pattern chat when logged in).

const MATCH_PREFIX = "match-";
const ACTIVE_CHAT_KEY = "elena.activeChat";

export const MAIN_CHAT = "main";

/** The chat the chat screen shows: MAIN_CHAT or a match's id. */
export function activeChat(): string {
  try {
    return localStorage.getItem(ACTIVE_CHAT_KEY) ?? MAIN_CHAT;
  } catch {
    return MAIN_CHAT;
  }
}

function setActiveChat(id: string): void {
  try {
    if (id === MAIN_CHAT) localStorage.removeItem(ACTIVE_CHAT_KEY);
    else localStorage.setItem(ACTIVE_CHAT_KEY, id);
  } catch {
    // ignore
  }
}

const matchVaultId = (id: string) => MATCH_PREFIX + id.replace(/[^a-z0-9-]/gi, "").slice(0, 60);

/**
 * Switches the chat screen to a chat. The main chat reopens the pattern chat if one is open in
 * this tab, else the device chat. A match's chat is made the first time.
 */
export async function switchChat(id: string): Promise<void> {
  if (id === MAIN_CHAT) {
    setActiveChat(MAIN_CHAT);
    if (session && !session.id.startsWith(MATCH_PREFIX)) return;
    lockVault();
    if (!(await restoreOpenChat())) await openDeviceVault();
    return;
  }
  const key = await deviceKey();
  // Leaving a pattern chat keeps it open in this tab, so coming back needs no pattern.
  const pattern = sessionStorage.getItem(OPEN_CHAT_KEY);
  session?.db.close();
  session = null;
  const vid = matchVaultId(id);
  session = { id: vid, key, db: await openDb(vid) };
  if (pattern) sessionStorage.setItem(OPEN_CHAT_KEY, pattern);
  if ((await getMeta<number>("createdAt")) === undefined) await putMeta("createdAt", Date.now());
  setActiveChat(id);
}

/** The id of the chat that is open (MAIN_CHAT or a match's id). */
export const openChatId = () =>
  session?.id.startsWith(MATCH_PREFIX) ? session.id.slice(MATCH_PREFIX.length) : MAIN_CHAT;

/**
 * Reads a chat's customization and last message without leaving the open chat. The main chat
 * reads the open pattern chat when logged in, else the device chat.
 */
export async function peekChat(
  id: string,
): Promise<{ last: StoredMessage | null; custom: Customization | null }> {
  const mainOpen = session !== null && !session.id.startsWith(MATCH_PREFIX);
  const own = id === MAIN_CHAT ? mainOpen : openChatId() === id && session !== null;
  const key = own ? session!.key : await deviceKey();
  const db = own
    ? session!.db
    : await openDb(id === MAIN_CHAT ? DEVICE_VAULT_ID : matchVaultId(id));
  try {
    const tx = (store: StoreName) => db.transaction(store).objectStore(store);
    const meta = (await done(tx("meta").get("customization"))) as
      ({ key: string } & Sealed) | undefined;
    const custom = meta ? await open<Customization | null>(key, meta) : null;
    const rows = (await done(tx("messages").getAll())) as Row[];
    rows.sort((x, y) => x.createdAt - y.createdAt);
    const lastRow = rows[rows.length - 1];
    const last = lastRow ? await open<StoredMessage>(key, lastRow) : null;
    return { last, custom };
  } catch {
    return { last: null, custom: null };
  } finally {
    if (!own) db.close();
  }
}

/** Deletes a match's chat (unmatch). */
export async function deleteMatchChat(id: string): Promise<void> {
  if (openChatId() === id) {
    lockVault();
    setActiveChat(MAIN_CHAT);
  }
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_PREFIX + matchVaultId(id));
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
    setTimeout(resolve, 1500);
  });
}

/** Deletes the main chat's unreadable messages and starts it fresh (only when asked). */
export async function resetDeviceVault(): Promise<void> {
  lockVault();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_PREFIX + DEVICE_VAULT_ID);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {
    // ignore
  }
  await writeBackupKey("");
}

// A pattern chat stays open across reloads in the same tab, until the tab closes or it's locked.
const OPEN_CHAT_KEY = "elena.openChat";

async function rememberOpenChat(vault: VaultKey): Promise<void> {
  try {
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", vault.key));
    sessionStorage.setItem(OPEN_CHAT_KEY, JSON.stringify({ id: vault.id, key: toB64(raw) }));
  } catch {
    // Not extractable or storage blocked: a reload will ask for the pattern again.
  }
}

/** Reopens the pattern chat that was open in this tab before a reload. */
export async function restoreOpenChat(): Promise<boolean> {
  try {
    const saved = sessionStorage.getItem(OPEN_CHAT_KEY);
    if (!saved) return false;
    const { id, key } = JSON.parse(saved) as { id: string; key: string };
    if (!vaultExists(id)) return false;
    const cryptoKey = await crypto.subtle.importKey("raw", fromB64(key), "AES-GCM", true, [
      "encrypt",
      "decrypt",
    ]);
    await unlockVault({ id, key: cryptoKey }, { create: false });
    return true;
  } catch {
    return false;
  }
}

let opening: Promise<void> | null = null;

/**
 * Opens whichever chat should be showing: the one already open, the pattern chat open in this
 * tab before a reload, or else the main chat. Overlapping calls share one open, so two screens
 * starting at once can't close each other's chat midway.
 */
export function openCurrentChat(): Promise<void> {
  if (isUnlocked()) return Promise.resolve();
  opening ??= (async () => {
    const chat = activeChat();
    if (chat !== MAIN_CHAT) {
      try {
        await switchChat(chat);
        return;
      } catch (err) {
        if (err instanceof UnreadableChatError) throw err;
        setActiveChat(MAIN_CHAT);
      }
    }
    if (!(await restoreOpenChat())) await openDeviceVault();
  })().finally(() => {
    opening = null;
  });
  return opening;
}

/** True when a pattern vault (not the everyday device vault) is open. */
export const inPatternVault = () =>
  session !== null && session.id !== DEVICE_VAULT_ID && !session.id.startsWith(MATCH_PREFIX);

export function lockVault(): void {
  session?.db.close();
  session = null;
  try {
    sessionStorage.removeItem(OPEN_CHAT_KEY);
  } catch {
    // ignore
  }
}

function current(): Session {
  if (!session) throw new Error("Vault is locked");
  return session;
}

// ---------- low-level encrypted records ----------

type StoreName = "messages" | "photos" | "memories" | "meta";
type Row = { id: string; createdAt: number } & Sealed;

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRows(store: StoreName, rows: unknown[]): Promise<void> {
  if (!rows.length) return;
  const tx = current().db.transaction(store, "readwrite");
  for (const r of rows) tx.objectStore(store).put(r);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getRows<T>(store: StoreName): Promise<T[]> {
  return done(current().db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
}

async function sealRecord<T extends { id: string; createdAt: number }>(value: T): Promise<Row> {
  return { id: value.id, createdAt: value.createdAt, ...(await seal(current().key, value)) };
}

async function openRecords<T>(store: "messages" | "memories"): Promise<T[]> {
  const { key } = current();
  const rows = await getRows<Row>(store);
  const out: T[] = [];
  for (const r of rows) {
    try {
      out.push(await open<T>(key, r));
    } catch {
      // Unreadable row (corrupt or from another key): skip it.
    }
  }
  // Saved messages that all fail to open mean the wrong key: say so instead of looking empty.
  if (rows.length > 0 && out.length === 0) throw new UnreadableChatError();
  return out;
}

async function putMeta(key: string, value: unknown): Promise<void> {
  await putRows("meta", [{ key, ...(await seal(current().key, value)) }]);
}

async function getMeta<T>(key: string): Promise<T | undefined> {
  const s = current();
  const row = await done(
    s.db.transaction("meta").objectStore("meta").get(key) as IDBRequest<
      (Sealed & { key: string }) | undefined
    >,
  );
  if (!row) return undefined;
  try {
    return await open<T>(s.key, row);
  } catch {
    return undefined;
  }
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

// ---------- name ----------

export const loadName = async () => (await getMeta<string | null>("name")) ?? null;
export const saveName = (name: string | null) => putMeta("name", name);

// ---------- messages ----------

export async function loadMessages(): Promise<StoredMessage[]> {
  return (await openRecords<StoredMessage>("messages")).sort((a, b) => a.createdAt - b.createdAt);
}

export async function addMessage(
  m: Omit<StoredMessage, "id" | "createdAt">,
): Promise<StoredMessage> {
  const row: StoredMessage = { ...m, id: newId(), createdAt: Date.now() };
  await putRows("messages", [await sealRecord(row)]);
  return row;
}

/** Saves changes to a message (e.g. a photo that was just unlocked). */
export async function updateMessage(m: StoredMessage): Promise<void> {
  await putRows("messages", [await sealRecord(m)]);
}

/** Saves her first message once, even if called twice (e.g. React strict mode). */
export async function ensureOpener(text: string): Promise<StoredMessage> {
  const row: StoredMessage = { id: "opener", role: "assistant", content: text, createdAt: 0 };
  await putRows("messages", [await sealRecord(row)]);
  return row;
}

// ---------- photos ----------

type PhotoRow = Row & { mime: string; captionSealed: Sealed };

export async function addPhoto(blob: Blob, caption: string): Promise<StoredPhoto> {
  return putPhoto(newId(), Date.now(), blob, caption);
}

/** Saves a photo under an id, replacing what was there (e.g. a preview by the real photo). */
export async function putPhoto(
  id: string,
  createdAt: number,
  blob: Blob,
  caption: string,
): Promise<StoredPhoto> {
  const { key } = current();
  const sealedImage = await sealBytes(key, new Uint8Array(await blob.arrayBuffer()));
  const row: PhotoRow = {
    id,
    createdAt,
    ...sealedImage,
    mime: blob.type || "image/jpeg",
    captionSealed: await seal(key, caption),
  };
  await putRows("photos", [row]);
  return { id, blob, caption, createdAt };
}

export async function loadPhotos(): Promise<Map<string, StoredPhoto>> {
  const { key } = current();
  const out = new Map<string, StoredPhoto>();
  for (const r of await getRows<PhotoRow>("photos")) {
    try {
      const bytes = await openBytes(key, r);
      out.set(r.id, {
        id: r.id,
        createdAt: r.createdAt,
        blob: new Blob([bytes], { type: r.mime }),
        caption: await open<string>(key, r.captionSealed),
      });
    } catch {
      // skip unreadable photo
    }
  }
  return out;
}

// ---------- memories ----------

export async function loadMemories(): Promise<StoredMemory[]> {
  return (await openRecords<StoredMemory>("memories")).sort((a, b) => b.createdAt - a.createdAt);
}

export async function addMemories(items: Memory[]): Promise<void> {
  const now = Date.now();
  await putRows(
    "memories",
    await Promise.all(items.map((m, i) => sealRecord({ ...m, id: newId(), createdAt: now + i }))),
  );
}

export async function forgetMemory(id: string): Promise<void> {
  await done(current().db.transaction("memories", "readwrite").objectStore("memories").delete(id));
}

// ---------- her customized look ----------
// Saved per chat. Portraits are base64 JPEGs (her reference photos for that look).

export type Customization = {
  persona: Persona;
  portraits: string[];
  /** Her ElevenLabs voice (a Discover match's own); her default voice when unset. */
  voice?: string;
};

export const loadCustomization = async () =>
  (await getMeta<Customization | null>("customization")) ?? null;
/** Saves her look. Her own voice (a Discover match's) stays when her look is edited. */
export async function saveCustomization(c: Customization): Promise<void> {
  const voice = c.voice ?? (await loadCustomization())?.voice;
  await putMeta("customization", voice ? { ...c, voice } : c);
}
export const clearCustomization = () => putMeta("customization", null);

// ---------- her contact photo ----------
// The id of one of her sent photos, chosen to stand for her (call screen, chat header).

export const loadContactPhoto = async () => (await getMeta<string | null>("contactPhoto")) ?? null;
export const saveContactPhoto = (photoId: string | null) => putMeta("contactPhoto", photoId);

// ---------- voicemails ----------

export const loadVoicemails = async () =>
  (await getMeta<VoicemailState | null>("voicemails")) ?? EMPTY_VOICEMAILS;
export const saveVoicemails = (v: VoicemailState) => putMeta("voicemails", v);

// ---------- photo in progress ----------
// Saved when she announces a photo, cleared when it arrives, so a photo interrupted by leaving
// the app (or a dropped connection) is finished automatically on return.

export type PendingPhoto = { request: PhotoRequest; history: Turn[]; startedAt: number };

export const loadPendingPhoto = async () =>
  (await getMeta<PendingPhoto | null>("pendingPhoto")) ?? null;
export const savePendingPhoto = (p: PendingPhoto) => putMeta("pendingPhoto", p);
export const clearPendingPhoto = () => putMeta("pendingPhoto", null);

// ---------- summary ----------

export const loadSummary = async () => (await getMeta<string>("summary")) ?? "";

export async function saveSummary(text: string, summarizedIds: string[]): Promise<void> {
  await putMeta("summary", text);
  const ids = new Set(summarizedIds);
  const updated = (await loadMessages())
    .filter((m) => ids.has(m.id))
    .map((m) => ({ ...m, summarized: true }));
  await putRows("messages", await Promise.all(updated.map(sealRecord)));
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
  version: 2;
  name: string | null;
  summary: string;
  messages: StoredMessage[];
  memories: StoredMemory[];
  photos: { id: string; caption: string; createdAt: number; dataUrl: string }[];
};

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Exports the open vault as a readable (unencrypted) file. */
export async function exportBackup(): Promise<Blob> {
  const photos = [...(await loadPhotos()).values()];
  const backup: Backup = {
    app: "elena",
    version: 2,
    name: await loadName(),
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

/** Replaces the open vault's contents with a backup file. */
export async function importBackup(file: File): Promise<void> {
  const data = JSON.parse(await file.text()) as Backup;
  if (data.app !== "elena" || data.version !== 2)
    throw new Error("That isn't an Elena backup file.");
  await clearVault();
  await saveName(data.name ?? null);
  await putMeta("summary", data.summary ?? "");
  await putRows("messages", await Promise.all(data.messages.map(sealRecord)));
  await putRows("memories", await Promise.all(data.memories.map(sealRecord)));
  const { key } = current();
  for (const p of data.photos) {
    const blob = await (await fetch(p.dataUrl)).blob();
    const row: PhotoRow = {
      id: p.id,
      createdAt: p.createdAt,
      ...(await sealBytes(key, new Uint8Array(await blob.arrayBuffer()))),
      mime: blob.type || "image/jpeg",
      captionSealed: await seal(key, p.caption),
    };
    await putRows("photos", [row]);
  }
  await putMeta("createdAt", Date.now());
}

async function clearVault(): Promise<void> {
  const stores: StoreName[] = ["messages", "photos", "memories", "meta"];
  const tx = current().db.transaction(stores, "readwrite");
  for (const s of stores) tx.objectStore(s).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Permanently deletes the open vault and locks. */
export async function eraseVault(): Promise<void> {
  const { id, db } = current();
  // Empty every store first: Safari can leave deleteDatabase waiting forever while any
  // connection is open, so the delete below is only a clean-up, not what erases the chat.
  const names = [...db.objectStoreNames];
  if (names.length) {
    const tx = db.transaction(names, "readwrite");
    for (const n of names) tx.objectStore(n).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Couldn't delete this chat."));
    });
  }
  lockVault();
  // The main chat is reopened under the same name right away, and Safari would queue that
  // behind a pending delete: emptying it is enough.
  if (id === DEVICE_VAULT_ID) return;
  setKnownVaults(knownVaults().filter((v) => v !== id));
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_PREFIX + id);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
    setTimeout(resolve, 1500);
  });
}
