// Turns a drawn pattern into a vault: an id (which on-device database to open) and an
// AES-GCM key that encrypts everything stored in it. Neither is ever saved: the pattern
// must be drawn again after a reload. A slow key derivation (PBKDF2, 310k rounds) makes
// guessing patterns from a copied database expensive.

const ITERATIONS = 310_000;
const SALT_KEY = "elena.salt";

export type VaultKey = { id: string; key: CryptoKey };

const subtle = () => globalThis.crypto.subtle;

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A random salt per device, so the same pattern gives different keys on different devices. */
export function deviceSalt(): Uint8Array<ArrayBuffer> {
  try {
    const existing = localStorage.getItem(SALT_KEY);
    if (existing) return fromB64(existing);
    const fresh = crypto.getRandomValues(new Uint8Array(16));
    localStorage.setItem(SALT_KEY, toB64(fresh));
    return fresh;
  } catch {
    return new TextEncoder().encode("elena-fallback-salt");
  }
}

export async function deriveVault(
  pattern: number[],
  salt: Uint8Array<ArrayBuffer> = deviceSalt(),
): Promise<VaultKey> {
  const base = await subtle().importKey(
    "raw",
    new TextEncoder().encode(`elena-pattern:${pattern.join("-")}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = new Uint8Array(
    await subtle().deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
      base,
      512,
    ),
  );
  // First half becomes the encryption key, second half the vault's database id.
  // Extractable so an open chat can survive a page reload (kept in sessionStorage for the tab).
  const key = await subtle().importKey("raw", bits.slice(0, 32), "AES-GCM", true, [
    "encrypt",
    "decrypt",
  ]);
  const id = Array.from(bits.slice(32, 48), (b) => b.toString(16).padStart(2, "0")).join("");
  return { id, key };
}

export type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

export async function sealBytes(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await subtle().encrypt({ name: "AES-GCM", iv }, key, bytes) };
}

export async function openBytes(key: CryptoKey, sealed: Sealed): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(
    await subtle().decrypt({ name: "AES-GCM", iv: sealed.iv }, key, sealed.data),
  );
}

export async function seal(key: CryptoKey, value: unknown): Promise<Sealed> {
  return sealBytes(key, new TextEncoder().encode(JSON.stringify(value)));
}

export async function open<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await openBytes(key, sealed))) as T;
}
