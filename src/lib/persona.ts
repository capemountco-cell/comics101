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
    opt("hourglass", "Curvy", "curvy hourglass figure"),
    opt("voluptuous", "Voluptuous", "voluptuous, full-figured body"),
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

/** The metals her pieces come in: one per woman, so her jewellery reads as one look. */
export const JEWELRY_METALS = ["gold", "silver", "rose-gold"] as const;

/** Earring styles ({m} is her metal): 42 styles x 3 metals x 6 placements = 756 earring looks. */
export const EARRING_STYLES = [
  "tiny {m} huggie hoops",
  "small diamond studs set in {m}",
  "pearl studs set in {m}",
  "thin {m} hoops",
  "chunky {m} hoops",
  "long {m} drop earrings",
  "tiny {m} star studs",
  "small {m} heart studs",
  "{m} ear climbers that curve up the lobe",
  "slim {m} threader earrings on a fine chain",
  "small {m} triangle studs",
  "opal studs set in {m}",
  "tiny {m} flower studs",
  "{m} hoops with a small dangling charm",
  "{m} tassel earrings",
  "square {m} geometric hoops",
  "small crystal drops on {m} hooks",
  "tiny {m} crescent-moon studs",
  "{m} paperclip-link drop earrings",
  "small emerald studs set in {m}",
  "{m} ball studs",
  "tiny {m} snake studs",
  "small {m} butterfly studs",
  "{m} huggies set with tiny white stones",
  "oval {m} hoops",
  "twisted {m} rope hoops",
  "{m} hoops with a single pearl drop",
  "small ruby studs set in {m}",
  "tiny sapphire studs set in {m}",
  "{m} lightning-bolt studs",
  "small {m} knot studs",
  "flat {m} disc drop earrings",
  "{m} chain-link hoops",
  "small turquoise studs set in {m}",
  "{m} feather drop earrings",
  "tiny {m} bow studs",
  "{m} hoops with a little star charm",
  "small hammered {m} hoops",
  "{m} studs shaped like tiny shells",
  "long {m} chain drop earrings with a bead at the end",
  "small black onyx studs set in {m}",
  "chunky {m} dome studs",
] as const;

/** Where she wears them: spelled out, so the image model adds no ear piercings of its own. */
export const EARRING_PLACEMENTS = [
  "one in each earlobe and no other ear piercings",
  "two in each earlobe, stacked, and no other ear piercings",
  "one in each earlobe plus a single tiny {m} stud high on her left ear, nothing else on her ears",
  "one in each earlobe plus one small {m} hoop through her right ear's upper rim, nothing else on her ears",
  "in her left earlobe only, her right ear bare",
  "one in each earlobe plus a small {m} ring through the middle of her right ear, nothing else on her ears",
] as const;

/** Necklaces ("" is none, so about a fifth wear none). */
export const NECKLACES = [
  "",
  "",
  "",
  "a delicate {m} chain with a tiny crescent-moon pendant",
  "two layered dainty {m} chains",
  "a single small pearl on a fine {m} chain",
  "a short {m} choker chain",
  "a thin black cord choker with a small {m} charm",
  "a {m} bar necklace",
  "a fine {m} chain with a tiny initial pendant",
  "a {m} snake chain",
  "a tiny {m} heart locket",
  "a {m} chain with a small evil-eye charm",
  "a {m} lariat necklace",
  "a {m} chain with a little sun pendant",
] as const;

/** Rings and bracelets ("" is none). */
export const HAND_JEWELRY = [
  "",
  "",
  "",
  "a few thin {m} stacking rings",
  "one chunky {m} signet ring",
  "a thin {m} bangle",
  "a {m} tennis bracelet",
  "a single {m} ring on her index finger",
  "a delicate {m} chain bracelet",
] as const;

const NO_JEWELRY =
  "wears no jewellery at all: no earrings, no ear piercings, no necklace, no rings";

/** FNV-1a over UTF-16 code units plus a final mix, so iOS makes the same picks for the same name. */
function nameHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Her jewellery, built from her name: earrings (style, metal and exactly where she wears them),
 * a necklace and rings, so it stays the same in all her photos. `ears` names her earrings for
 * the deck, which never shows two women with the same ones. Never Elena's fish necklace.
 */
export function jewelryFor(name: string): { text: string; ears: string } {
  const key = name.trim().toLowerCase();
  if (key === character.name.toLowerCase()) return { text: ELENA_JEWELRY, ears: "elena" };
  const at = <T>(list: readonly T[], salt: string) =>
    list[nameHash(`${salt}:${key}`) % list.length]!;
  const roll = nameHash(`jewelry:${key}`) % 12;
  if (roll === 0) return { text: NO_JEWELRY, ears: "none" };
  const metal = at(JEWELRY_METALS, "metal");
  const m = (s: string) => s.replaceAll("{m}", metal);
  const bare = roll === 1;
  const style = EARRING_STYLES.indexOf(at(EARRING_STYLES, "earrings"));
  const place = EARRING_PLACEMENTS.indexOf(at(EARRING_PLACEMENTS, "placement"));
  const necklace = bare ? at(NECKLACES.slice(3), "necklace") : at(NECKLACES, "necklace");
  const hands = at(HAND_JEWELRY, "hands");
  const ears = bare ? "" : `${m(EARRING_STYLES[style]!)}, ${m(EARRING_PLACEMENTS[place]!)}`;
  const pieces = [ears, m(necklace), m(hands)].filter(Boolean);
  const text = `always wears ${pieces.join("; ")}${necklace ? "" : "; no necklace"}${bare ? "; no earrings and no ear piercings" : ""}`;
  return { text, ears: bare ? "bare" : `${style}.${metal}.${place}` };
}

/** Her jewellery in words: Elena's signature, or her own (or none). */
export function personaJewelry(p: Persona): string {
  return jewelryFor(p.name).text;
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
  return j.replace(/^always wears /, "").replace(/; no necklace$/, "") + ", ";
}

export const personaSkin = (p: Persona) => SKIN[p.ethnicity] ?? SKIN["nordic"];
export const personaPersonality = (p: Persona) => pick("personality", p.personality).prompt;
export const personaRelationship = (p: Persona) => pick("relationship", p.relationship).prompt;
export const personaLabel = (key: PersonaKey, id: string) => pick(key, id).label;
