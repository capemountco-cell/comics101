// Discover: an endless deck of women to swipe. Card 1 is her as you've customized her (your
// default); after her come random mixes of the "Customize her" options, each with her own name,
// dealt in batches of 11 as you swipe, with no daily limit.
// Shared by the web app and the iOS app's server (the iOS app mirrors it in Swift).
import {
  PERSONA_OPTIONS,
  type Persona,
  type PersonaKey,
  jewelryFor,
  personaLabel,
} from "./persona";
import { personaLocation, personaOutfits } from "./persona-style";
import { DEFAULT_VOICE_ID } from "./voices";

/** The first deal: card 1 plus 11 new faces. More are dealt in batches of 11 as you swipe. */
export const DECK_SIZE = 12;
export const BATCH_SIZE = DECK_SIZE - 1;
/** Deal the next batch when this few unseen faces are left. */
export const DEAL_MORE_AT = 4;

/** No daily limit: only a burst cap per minute (per wallet, or per IP without one), against abuse. */
export const DISCOVER_PER_MINUTE = { card: 60, photo: 40, hello: 30 } as const;
export type DiscoverKind = keyof typeof DISCOVER_PER_MINUTE;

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
  nordic: [
    "Freya",
    "Astrid",
    "Ingrid",
    "Linnea",
    "Saga",
    "Elsa",
    "Sigrid",
    "Maja",
    "Tuva",
    "Ebba",
    "Liv",
    "Signe",
    "Alva",
    "Hedda",
    "Runa",
    "Selma",
  ],
  european: [
    "Chloe",
    "Sienna",
    "Giulia",
    "Camille",
    "Nina",
    "Ruby",
    "Tessa",
    "Lena",
    "Clara",
    "Elodie",
    "Marta",
    "Ines",
    "Greta",
    "Alice",
    "Daria",
    "Bianca",
  ],
  latina: [
    "Sofia",
    "Valentina",
    "Camila",
    "Lucia",
    "Mariana",
    "Paola",
    "Ximena",
    "Daniela",
    "Renata",
    "Gabriela",
    "Isabela",
    "Catalina",
    "Luna",
    "Alejandra",
    "Fernanda",
    "Carolina",
  ],
  black: [
    "Maya",
    "Imani",
    "Zuri",
    "Amara",
    "Nia",
    "Kayla",
    "Ayana",
    "Jada",
    "Nala",
    "Adaeze",
    "Simone",
    "Kiara",
    "Sade",
    "Tiana",
    "Ebony",
    "Chioma",
  ],
  "east-asian": [
    "Aiko",
    "Mei",
    "Yuna",
    "Hana",
    "Jia",
    "Sora",
    "Mina",
    "Rin",
    "Xiu",
    "Seo-yeon",
    "Mai",
    "Lan",
    "Haruka",
    "Ji-woo",
    "Ling",
    "Emi",
  ],
  "south-asian": [
    "Priya",
    "Anika",
    "Riya",
    "Meera",
    "Isha",
    "Tara",
    "Kavya",
    "Diya",
    "Nisha",
    "Aanya",
    "Sana",
    "Pooja",
    "Zara",
    "Rhea",
    "Leela",
    "Asha",
  ],
  "middle-eastern": [
    "Layla",
    "Yasmin",
    "Nour",
    "Leila",
    "Dalia",
    "Sahar",
    "Rania",
    "Mira",
    "Farah",
    "Lina",
    "Salma",
    "Hala",
    "Amira",
    "Dina",
    "Reem",
    "Noor",
  ],
  mixed: [
    "Jade",
    "Skye",
    "Aaliyah",
    "Kira",
    "Zoe",
    "Naomi",
    "Leah",
    "Mila",
    "Aria",
    "Nadia",
    "Sasha",
    "Tia",
    "Gia",
    "Rosa",
    "Eden",
    "Raya",
  ],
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
  // Ages spread across every band, leaning younger (20–24, 25–29, 30–34, 35–42).
  age: { "21-25": 0.34, "26-30": 0.34, "31-35": 0.2, "36-45": 0.12 },
  bust: { medium: 0.4, large: 0.35, "very-large": 0.15, huge: 0.1 },
  // Most women have no tattoos; the rest each get their own design (see persona-style).
  tattoos: { none: 0.55, small: 0.3, several: 0.15 },
  // Braids were coming up far too often; each style also has its own versions (persona-style).
  hairStyle: {
    ponytail: 0.14,
    "long-straight": 0.2,
    "long-wavy": 0.22,
    curly: 0.17,
    bob: 0.17,
    braids: 0.1,
  },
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
  outfits: ReadonlySet<string> = new Set(),
): Persona {
  const p = {} as Record<PersonaKey, string>;
  for (const key of Object.keys(PERSONA_OPTIONS) as PersonaKey[]) {
    const fixed = (filters as Record<string, string | undefined>)[key];
    const ids = PERSONA_OPTIONS[key].map((o) => o.id);
    p[key] = fixed && ids.includes(fixed) ? fixed : pickWeighted(key, ids, r);
  }
  // Discover is about meeting someone new.
  p.relationship = "stranger";
  const all = NAMES[p.ethnicity] ?? NAMES["european"]!;
  const names = all.filter((n) => !taken.includes(n));
  // No two women in a deck wear the same earrings (her jewellery comes from her name) or the
  // same outfit (from her name and look).
  const worn = new Set(taken.map((n) => jewelryFor(n).ears));
  const fresh = names.filter((n) => !worn.has(jewelryFor(n).ears));
  const unworn = fresh.filter((n) =>
    personaOutfits({ name: n, ...p } as Persona).every((o) => !outfits.has(o)),
  );
  const name = pickFrom(
    unworn.length ? unworn : fresh.length ? fresh : names.length ? names : all,
    r,
  );
  return { name, ...p } as Persona;
}

export type DeckWoman = {
  /** Stable id: the deck's seed and her place in it. */
  id: string;
  persona: Persona;
  voice: string;
};

/**
 * A batch of 11 new faces. The first (from = 1) is cards 2-12 (card 1 is your default, added by
 * the app); later batches continue the numbering. `taken` holds recent names so they don't repeat.
 */
export function buildDeck(
  seed: number,
  filters: DeckFilters = {},
  defaultName = "",
  from = 1,
  taken: string[] = [],
): DeckWoman[] {
  const r = seededRandom(from === 1 ? seed : (seed ^ Math.imul(from, 2654435761)) >>> 0);
  const recent = [defaultName, ...taken.slice(-20)];
  const outfits = new Set<string>();
  const out: DeckWoman[] = [];
  for (let i = from; i < from + BATCH_SIZE; i++) {
    const persona = randomPersona(r, filters, recent, outfits);
    recent.push(persona.name);
    for (const o of personaOutfits(persona)) outfits.add(o);
    out.push({ id: `${seed.toString(36)}-${i}`, persona, voice: DEFAULT_VOICE_ID });
  }
  return out;
}

/** The two chips on her card: ethnicity and where she lives ("NY, USA"). */
export function cardTags(p: Persona): [string, string] {
  return [personaLabel("ethnicity", p.ethnicity), personaLocation(p)];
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
