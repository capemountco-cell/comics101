// Discover: a deck of 12 women to swipe. Card 1 is her as you've customized her (your default);
// cards 2-12 are random mixes of the "Customize her" options, each with her own name and voice.
// Shared by the web app and the iOS app's server (the iOS app mirrors it in Swift).
import { PERSONA_OPTIONS, type Persona, type PersonaKey, personaLabel } from "./persona";
import { DEFAULT_VOICE_ID } from "./voices";

export const DECK_SIZE = 12;

/** Free generations per day (per wallet, or per IP without one). */
export const DISCOVER_LIMITS = { card: 40, photo: 45, hello: 40 } as const;
export type DiscoverKind = keyof typeof DISCOVER_LIMITS;

/** The three photos on her profile, made after you open it. Only she is ever in focus. */
export const PROFILE_PHOTOS = ["bikini", "lingerie", "casual"] as const;
export type ProfilePhotoKind = (typeof PROFILE_PHOTOS)[number];
export const PROFILE_PHOTO_LABELS: Record<ProfilePhotoKind, string> = {
  bikini: "Bikini · outdoors",
  lingerie: "Lingerie · indoors",
  casual: "Casual · outdoors",
};

/** The filters on "Shuffle her look": any key left out is random. */
export type DeckFilters = Partial<Record<FilterKey, string>>;
export const FILTER_KEYS = ["age", "ethnicity", "hairColor", "body", "personality"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

const NAMES: Record<string, string[]> = {
  nordic: ["Freya", "Astrid", "Ingrid", "Linnea", "Saga", "Elsa"],
  european: ["Chloe", "Sienna", "Giulia", "Camille", "Nina", "Ruby", "Tessa", "Lena"],
  latina: ["Sofia", "Valentina", "Camila", "Lucia", "Mariana", "Paola"],
  black: ["Maya", "Imani", "Zuri", "Amara", "Nia", "Kayla"],
  "east-asian": ["Aiko", "Mei", "Yuna", "Hana", "Jia", "Sora"],
  "south-asian": ["Priya", "Anika", "Riya", "Meera", "Isha", "Tara"],
  "middle-eastern": ["Layla", "Yasmin", "Nour", "Leila", "Dalia", "Sahar"],
  mixed: ["Jade", "Skye", "Aaliyah", "Kira", "Zoe", "Naomi"],
};

/** Deterministic random numbers from a seed (so a deck can be rebuilt the same way). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const pickFrom = <T>(list: readonly T[], r: () => number): T =>
  list[Math.floor(r() * list.length)]!;

/**
 * Some options are weighted in Discover so the deck has a real mix of body types instead of
 * mostly the biggest choices. Shares must add up to 1; same weights in the iOS app.
 */
const WEIGHTS: Partial<Record<PersonaKey, Record<string, number>>> = {
  bust: { medium: 0.4, large: 0.35, "very-large": 0.15, huge: 0.1 },
};

function pickWeighted(key: PersonaKey, ids: string[], r: () => number): string {
  const w = WEIGHTS[key];
  if (!w) return pickFrom(ids, r);
  let x = r();
  for (const id of ids) {
    x -= w[id] ?? 0;
    if (x < 0) return id;
  }
  return ids[ids.length - 1]!;
}

/** One random woman: every option random unless the filters fix it. */
export function randomPersona(
  r: () => number,
  filters: DeckFilters = {},
  taken: string[] = [],
): Persona {
  const p = {} as Record<PersonaKey, string>;
  for (const key of Object.keys(PERSONA_OPTIONS) as PersonaKey[]) {
    const fixed = (filters as Record<string, string | undefined>)[key];
    const ids = PERSONA_OPTIONS[key].map((o) => o.id);
    p[key] = fixed && ids.includes(fixed) ? fixed : pickWeighted(key, ids, r);
  }
  // Discover is about meeting someone new.
  p.relationship = "stranger";
  const names = (NAMES[p.ethnicity] ?? NAMES["european"]!).filter((n) => !taken.includes(n));
  const name = pickFrom(names.length ? names : NAMES["european"]!, r);
  return { name, ...p } as Persona;
}

export type DeckWoman = {
  /** Stable id: the deck's seed and her place in it. */
  id: string;
  persona: Persona;
  voice: string;
};

/** Cards 2-12 of a deck (card 1 is your default, added by the app). */
export function buildDeck(seed: number, filters: DeckFilters = {}, defaultName = ""): DeckWoman[] {
  const r = seededRandom(seed);
  const taken = [defaultName];
  const out: DeckWoman[] = [];
  for (let i = 1; i < DECK_SIZE; i++) {
    const persona = randomPersona(r, filters, taken);
    taken.push(persona.name);
    out.push({ id: `${seed.toString(36)}-${i}`, persona, voice: DEFAULT_VOICE_ID });
  }
  return out;
}

/** The two chips on her card: ethnicity and personality. */
export function cardTags(p: Persona): [string, string] {
  return [personaLabel("ethnicity", p.ethnicity), personaLabel("personality", p.personality)];
}

/** Validates filters from the client. */
export function parseFilters(raw: unknown): DeckFilters {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: DeckFilters = {};
  for (const k of FILTER_KEYS) {
    const v = r[k];
    if (typeof v === "string" && PERSONA_OPTIONS[k].some((o) => o.id === v)) out[k] = v;
  }
  return out;
}
