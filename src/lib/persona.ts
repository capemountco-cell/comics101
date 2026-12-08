// Her customizable look and personality ("Customize her" screen). Every option is a fixed
// choice from these lists, validated on the server, so the description sent to the models is
// always one we wrote. Ages start at 20: nothing framed as young is offered.
import { character } from "./character";
import { personaStyle } from "./persona-style";

type Option = { id: string; label: string; prompt: string };

const opt = (id: string, label: string, prompt: string = label.toLowerCase()): Option => ({
  id,
  label,
  prompt,
});

export const PERSONA_OPTIONS = {
  age: [
    // Ids are kept from the old 21-25 / 26-30 / 31-35 / 36-45 bands so saved profiles still
    // load; labels and ages are 20–24 / 25–29 / 30–34 / 35–42 (see AGE_RANGES, personaAge).
    opt("21-25", "20–24"),
    opt("26-30", "25–29"),
    opt("31-35", "30–34"),
    opt("36-45", "35–42"),
  ],
  ethnicity: [
    opt("nordic", "Scandinavian", "Scandinavian-looking"),
    opt("european", "European", "European"),
    opt("latina", "Latina", "Latina"),
    opt("black", "Black", "Black"),
    opt("east-asian", "East Asian", "East Asian"),
    opt("south-asian", "South Asian", "South Asian"),
    opt("middle-eastern", "Middle Eastern", "Middle Eastern"),
    opt("mixed", "Mixed", "mixed-race"),
  ],
  eyes: [
    opt("blue-grey", "Blue-grey", "striking blue-grey eyes"),
    opt("blue", "Blue", "bright blue eyes"),
    opt("green", "Green", "green eyes"),
    opt("hazel", "Hazel", "warm hazel eyes"),
    opt("brown", "Brown", "brown eyes"),
    opt("dark-brown", "Dark brown", "deep dark brown eyes"),
  ],
  hairStyle: [
    opt(
      "ponytail",
      "Slicked ponytail",
      "usually slicked straight back into a low wavy ponytail or a messy bun",
    ),
    opt("long-straight", "Long straight", "long, straight and sleek"),
    opt("long-wavy", "Long wavy", "long, loose and wavy"),
    opt("curly", "Curly", "big natural curls"),
    opt("bob", "Bob", "a chic chin-length bob"),
    opt("braids", "Braids", "long braids"),
  ],
  hairColor: [
    opt("honey-blonde", "Honey blonde", "honey-blonde hair with slightly darker roots"),
    opt("platinum", "Platinum", "platinum blonde hair"),
    opt("brunette", "Brunette", "rich brunette hair"),
    opt("black", "Black", "glossy black hair"),
    opt("auburn", "Auburn", "auburn red hair"),
    opt("copper", "Copper", "bright copper hair"),
    opt("balayage", "Brunette balayage", "brunette hair with sun-kissed honey balayage highlights"),
  ],
  body: [
    opt("hourglass", "Curvy hourglass", "curvy hourglass figure"),
    opt("voluptuous", "Voluptuous", "voluptuous, full-figured body"),
    opt("athletic", "Athletic", "toned, athletic body"),
    opt("slim", "Slim", "slim, slender figure"),
    opt("thick", "Thick", "thick, curvy body with full hips and thighs"),
  ],
  bust: [
    opt("medium", "Medium", "a natural medium bust"),
    opt("large", "Large", "a large, full bust"),
    opt("very-large", "Very large", "a very full, large bust (always clearly busty)"),
    opt("huge", "Huge", "a huge, very full bust (always very busty)"),
  ],
  butt: [
    opt("small", "Small", "a small, perky butt"),
    opt("round", "Round", "a round, shapely butt"),
    opt("athletic", "Athletic", "a firm, athletic butt"),
    opt("large", "Large", "a large, curvy butt"),
  ],
  personality: [
    opt("flirty", "Flirty & playful", "warm, teasing and quick-witted; flirts with confidence"),
    opt(
      "sweet",
      "Sweet & caring",
      "sweet, affectionate and caring; flirts softly and makes them feel special",
    ),
    opt(
      "bold",
      "Confident & bold",
      "confident, bold and direct; takes the lead and says exactly what she wants",
    ),
    opt(
      "shy",
      "Shy but curious",
      "a little shy at first but curious and quietly flirty, opening up as they talk",
    ),
    opt(
      "witty",
      "Witty & sarcastic",
      "witty, sarcastic and playful; teases a lot and loves banter",
    ),
  ],
  tattoos: [
    opt("none", "None", "no tattoos anywhere on her skin"),
    opt("small", "Small & delicate", "a few small, delicate fine-line tattoos"),
    opt(
      "several",
      "Several",
      "several tattoos: a sleeve on one forearm and a script tattoo on her chest",
    ),
  ],
  relationship: [
    opt("crush", "New crush", "someone you're getting close to and have a crush on"),
    opt(
      "girlfriend",
      "Girlfriend",
      "their girlfriend, already together and comfortable with each other",
    ),
    opt("stranger", "Stranger", "someone you just met online, intrigued and getting to know them"),
    opt("best-friend", "Best friend", "their best friend, with an obvious spark between you"),
  ],
} as const;

export type PersonaKey = keyof typeof PERSONA_OPTIONS;
export type Persona = { name: string } & { [K in PersonaKey]: string };

/** Elena as she is today. */
export const DEFAULT_PERSONA: Persona = {
  name: character.name,
  age: "26-30",
  ethnicity: "european",
  eyes: "hazel",
  hairStyle: "long-wavy",
  hairColor: "balayage",
  tattoos: "none",
  body: "hourglass",
  bust: "very-large",
  butt: "round",
  personality: "flirty",
  relationship: "crush",
};

export const PERSONA_LABELS: Record<PersonaKey, string> = {
  age: "Age",
  ethnicity: "Ethnicity",
  eyes: "Eye colour",
  hairStyle: "Hair style",
  hairColor: "Hair colour",
  body: "Body type",
  bust: "Bust",
  butt: "Butt",
  tattoos: "Tattoos",
  personality: "Personality",
  relationship: "Relationship",
};

const pick = (key: PersonaKey, id: string): Option =>
  PERSONA_OPTIONS[key].find((o) => o.id === id) ??
  PERSONA_OPTIONS[key].find((o) => o.id === DEFAULT_PERSONA[key])!;

/** Validates an untrusted persona: unknown choices fall back to the defaults. */
export function parsePersona(raw: unknown): Persona {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name =
    typeof r["name"] === "string"
      ? r["name"]
          .replace(/[^\p{L}\p{M}' -]/gu, "")
          .trim()
          .slice(0, 20)
      : "";
  const out = { ...DEFAULT_PERSONA, name: name || DEFAULT_PERSONA.name };
  for (const key of Object.keys(PERSONA_OPTIONS) as PersonaKey[]) {
    const v = r[key];
    out[key] = typeof v === "string" ? pick(key, v).id : DEFAULT_PERSONA[key];
  }
  return out;
}

export const isDefaultPersona = (p: Persona) =>
  (Object.keys(DEFAULT_PERSONA) as (keyof Persona)[]).every((k) => p[k] === DEFAULT_PERSONA[k]);

/** Each age band's youngest and oldest age. */
export const AGE_RANGES: Record<string, [number, number]> = {
  "21-25": [20, 24],
  "26-30": [25, 29],
  "31-35": [30, 34],
  "36-45": [35, 42],
};

/**
 * Her exact age: somewhere in her band, picked from her name so it never changes (same in the
 * iOS app: the sum of the name's UTF-16 code units). Elena as shipped stays character.age.
 */
export function personaAge(p: Persona): number {
  if (isDefaultPersona(p)) return character.age;
  const [lo, hi] = AGE_RANGES[pick("age", p.age).id] ?? [25, 29];
  let sum = 0;
  for (let i = 0; i < p.name.length; i++) sum += p.name.charCodeAt(i);
  return lo + (sum % (hi - lo + 1));
}

/** Elena's own signature jewellery. Nobody else wears it. */
const ELENA_JEWELRY =
  "always wears chunky gold teardrop hoop earrings and a thin gold rope chain with a small gold fish pendant";

/**
 * Jewellery for everyone else: each woman gets one look, picked from her name, so it stays the
 * same in all her photos; some wear none at all. Never Elena's fish necklace.
 */
export const JEWELRY = [
  "wears no jewellery at all, no necklace and no earrings",
  "wears no necklace and no earrings, bare neck and ears",
  "always wears tiny silver huggie hoop earrings and no necklace",
  "always wears small diamond stud earrings and a delicate silver chain with a tiny crescent-moon pendant",
  "always wears thin gold hoop earrings and two layered dainty gold chains with no pendant",
  "always wears pearl stud earrings and a single small pearl on a fine gold chain",
  "always wears silver ear cuffs and a short silver choker chain",
  "always wears small gold star stud earrings and no necklace",
  "always wears a tiny nose stud and small silver hoop earrings, no necklace",
  "always wears a thin black cord choker with a small silver charm and silver stud earrings",
  "always wears long gold drop earrings and no necklace",
  "always wears a rose-gold bar necklace and tiny rose-gold studs",
] as const;

/** FNV-1a over UTF-16 code units, so iOS picks the same jewellery for the same name. */
function nameHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Her jewellery in words: Elena's signature, or her own (or none). */
export function personaJewelry(p: Persona): string {
  if (p.name.trim().toLowerCase() === character.name.toLowerCase()) return ELENA_JEWELRY;
  return JEWELRY[nameHash(p.name.trim().toLowerCase()) % JEWELRY.length]!;
}

/** Her look in words, used for every photo (jewellery last; leave it out with jewelry: false). */
export function personaAppearance(p: Persona, opts: { jewelry?: boolean } = {}): string {
  const style = personaStyle(p);
  return [
    `${personaAge(p)}-year-old ${pick("ethnicity", p.ethnicity).prompt} woman`,
    `${pick("hairColor", p.hairColor).prompt}, ${style?.hair ?? pick("hairStyle", p.hairStyle).prompt}`,
    pick("eyes", p.eyes).prompt,
    SKIN[p.ethnicity] ?? SKIN["nordic"],
    ...(style
      ? [style.face, style.feature]
      : ["light freckles across her nose and cheeks", "full natural lips, softly defined brows"]),
    `${pick("body", p.body).prompt} with ${pick("bust", p.bust).prompt} and ${pick("butt", p.butt).prompt}`,
    style ? style.makeup : "minimal no-makeup look",
    ...(style ? [`her style: ${style.aesthetic}`] : []),
    style ? style.tattoo : pick("tattoos", p.tattoos).prompt,
    ...(opts.jewelry === false ? [] : [personaJewelry(p)]),
  ].join(", ");
}

/** Skin tone and features for each ethnicity, so the image model doesn't drift to a default. */
const SKIN: Record<string, string> = {
  nordic: "fair Nordic skin with rosy cheeks, Scandinavian facial features",
  european: "sun-kissed olive European skin with rosy cheeks, Southern European facial features",
  latina: "warm golden-tan Latina skin, Latin American facial features",
  black: "deep brown skin, Black African facial features",
  "east-asian":
    "light golden East Asian skin, East Asian facial features with monolid or soft double-lid eyes",
  "south-asian": "warm brown South Asian skin, South Asian facial features",
  "middle-eastern": "olive-tan Middle Eastern skin, Middle Eastern facial features",
  mixed: "light-brown skin from a Black and white mixed heritage, mixed-race facial features",
};

/** The visible features that identify her when her face is hidden. */
export function personaIdentifiers(p: Persona): string {
  return `${pick("hairColor", p.hairColor).prompt} (${pick("hairStyle", p.hairStyle).label.toLowerCase()}), ${identifyingJewelry(p)}${pick("body", p.body).prompt} with ${pick("bust", p.bust).prompt}, ${personaStyle(p)?.tattoo ?? pick("tattoos", p.tattoos).prompt}`;
}

/** Her jewellery as a short identifier, or nothing when she wears none. */
function identifyingJewelry(p: Persona): string {
  const j = personaJewelry(p);
  if (j.startsWith("wears no")) return "";
  return j.replace(/^always wears /, "").replace(/, no necklace$/, "") + ", ";
}

export const personaSkin = (p: Persona) => SKIN[p.ethnicity] ?? SKIN["nordic"];
export const personaPersonality = (p: Persona) => pick("personality", p.personality).prompt;
export const personaRelationship = (p: Persona) => pick("relationship", p.relationship).prompt;
export const personaLabel = (key: PersonaKey, id: string) => pick(key, id).label;
