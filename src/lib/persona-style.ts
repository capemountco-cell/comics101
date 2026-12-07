// What makes each woman in Discover her own person beyond the "Customize her" options: her
// fashion, makeup, a distinguishing feature, her job and hobbies, where her main photo was taken
// and how it was shot. Each is picked from her look (a stable hash), so she stays the same in
// every photo, bio and voice note, and two women with similar options still look and feel
// different. Elena keeps her own hand-written look and has none of this.
import { character } from "./character";
import type { Persona } from "./persona";

export type PersonaStyle = {
  /** Her fashion in a phrase, used in her look. */
  aesthetic: string;
  /** What she wears in her main (card) photo and her casual profile photo. */
  outfit: string;
  makeup: string;
  /** One distinguishing feature: freckles, a beauty mark, glasses, a piercing… */
  feature: string;
  job: string;
  hobbies: string;
  /** Where she lives. */
  city: string;
  /** A quirk or detail of her life she can bring up. */
  quirk: string;
  /** Her usual expression in photos. */
  expression: string;
  /** Where and how her main photo was taken. */
  portrait: { scene: string; shot: string };
  /** Where her casual profile photo was taken. */
  casualScene: string;
  /** Her beach / pool photo. */
  swim: { scene: string; outfit: string };
  /** Her indoor lingerie photo. */
  lingerie: { scene: string; outfit: string };
  /** The camera and light of her photos. */
  photo: string;
};

type Look = { aesthetic: string; outfit: string; casualScene: string };

const LOOKS: Look[] = [
  {
    aesthetic: "edgy alt style: black clothes, chunky boots, silver rings",
    outfit: "a cropped black band tee, a black mini skirt and a studded belt",
    casualScene: "outside a record store covered in gig posters",
  },
  {
    aesthetic: "preppy, polished style",
    outfit: "a fitted cream cable-knit sweater over a collared shirt and a pleated mini skirt",
    casualScene: "a leafy university quad with old brick buildings",
  },
  {
    aesthetic: "boho free-spirit style: flowy fabrics, layered bracelets",
    outfit: "a flowy floral wrap top and a long tiered skirt",
    casualScene: "a sunny flower market full of colour",
  },
  {
    aesthetic: "sporty gym-girl style",
    outfit: "a matching sage-green sports bra and high-waisted leggings",
    casualScene: "a bright modern gym with mirrors and weights",
  },
  {
    aesthetic: "glamorous going-out style",
    outfit: "a satin slip dress in emerald green with strappy heels",
    casualScene: "a stylish cocktail bar with warm low lighting",
  },
  {
    aesthetic: "clean minimalist style in neutral tones",
    outfit: "a fitted white tank top, a camel trench coat and straight-leg jeans",
    casualScene: "a quiet modern café with concrete walls and big windows",
  },
  {
    aesthetic: "streetwear style: oversized jackets, sneakers, caps",
    outfit: "an oversized vintage varsity jacket over a crop top, cargo pants and chunky sneakers",
    casualScene: "a graffiti-covered city alley in afternoon sun",
  },
  {
    aesthetic: "retro 70s style",
    outfit: "a fitted ribbed turtleneck, high-waisted flared jeans and tinted sunglasses",
    casualScene: "next to a vintage car on a sunny boulevard",
  },
  {
    aesthetic: "soft cottagecore style",
    outfit: "a puff-sleeve gingham sundress",
    casualScene: "a picnic blanket in a wildflower meadow",
  },
  {
    aesthetic: "sharp business-chic style",
    outfit: "a tailored blazer over a silk camisole and wide-leg trousers",
    casualScene: "a glass office lobby with a city view",
  },
  {
    aesthetic: "outdoorsy adventurer style",
    outfit: "a fitted fleece zip-up, hiking shorts and trail boots",
    casualScene: "a mountain trail lookout with pine trees",
  },
  {
    aesthetic: "dark romantic goth style: lace, velvet, dark lipstick",
    outfit: "a black velvet corset top with lace sleeves and a long black skirt",
    casualScene: "an old stone church courtyard at dusk",
  },
  {
    aesthetic: "Y2K pop style: bright colours, butterfly clips",
    outfit: "a baby-pink baby tee, a low-rise denim mini skirt and platform sandals",
    casualScene: "a neon-lit arcade",
  },
  {
    aesthetic: "artsy creative style: paint-splattered denim, bold colours",
    outfit: "paint-splattered denim overalls over a striped crop top",
    casualScene: "a sunlit art studio full of canvases",
  },
];

const MAKEUP = [
  "a bare, no-makeup look",
  "a bold red lip and clean skin",
  "sharp black winged eyeliner",
  "full glam makeup with lashes and contour",
  "dewy glowing skin and glossy lips",
  "smoky eye makeup",
  "soft natural makeup with a pink blush",
  "dark berry lipstick",
  "glittery shimmer on her eyelids",
  "brown lip liner and a glossy nude lip",
];

const FEATURES = [
  "freckles across her nose and cheeks",
  "a small beauty mark above her lip",
  "deep dimples when she smiles",
  "thin-framed round glasses",
  "a delicate septum ring",
  "full straight-cut bangs",
  "a small gap between her front teeth",
  "thick, bold eyebrows",
  "a tiny nose ring",
  "a sun-kissed tan with faint tan lines",
  "long dramatic eyelashes",
  "a light dusting of freckles on her shoulders",
  "a beauty mark on her cheekbone",
  "cat-eye glasses",
];

const JOBS = [
  "ER nurse",
  "tattoo artist",
  "barista who's saving up to open her own café",
  "yoga teacher",
  "law student",
  "DJ who plays weekend club nights",
  "line cook at a busy restaurant",
  "surf instructor",
  "veterinary technician",
  "flight attendant",
  "graphic designer",
  "kindergarten teacher",
  "real-estate agent",
  "personal trainer",
  "bartender",
  "marine biology grad student",
  "hairstylist",
  "software developer",
  "photographer",
  "makeup artist",
];

const HOBBIES = [
  "thrifting and vintage markets",
  "rock climbing",
  "horror movies and true crime podcasts",
  "baking way too many cookies",
  "salsa dancing",
  "video games and late-night co-op",
  "hiking and camping",
  "reading fantasy novels",
  "concerts and festivals",
  "painting and pottery",
  "trying every new ramen place",
  "running half marathons",
  "plants, far too many plants",
  "karaoke nights",
  "road trips with no plan",
  "tarot and astrology",
  "skateboarding",
  "cooking for friends",
];

const CITIES = [
  "Austin",
  "Barcelona",
  "Melbourne",
  "Toronto",
  "Miami",
  "Berlin",
  "Seattle",
  "London",
  "Chicago",
  "San Diego",
  "Amsterdam",
  "Denver",
  "New Orleans",
  "Brooklyn",
  "Vancouver",
  "Nashville",
  "Copenhagen",
  "Los Angeles",
  "Dublin",
  "Atlanta",
];

const QUIRKS = [
  "has a rescue dog called Biscuit who hates her ex",
  "is learning Japanese and is terrible at it",
  "has a twin sister everyone mixes her up with",
  "can't sleep without a podcast on",
  "has a cat named Waffles who sits on her laptop",
  "drives a beat-up old convertible she refuses to sell",
  "is always ten minutes late and owns it",
  "collects vinyl records and has opinions about them",
  "is training for her first marathon and complains about it daily",
  "grew up on a farm and can drive a tractor",
  "keeps a film camera in her bag at all times",
  "just moved into her first apartment without roommates",
  "plays bass in a friend's garage band",
  "is obsessed with spicy food and hot-sauce challenges",
  "lived abroad for a year and still misses it",
  "has a very loud, very nosy group chat with her best friends",
];

const EXPRESSIONS = [
  "a big open-mouthed laugh",
  "a soft, shy smile, glancing slightly away",
  "a confident smirk",
  "a serious, intense look straight into the lens",
  "a playful wink",
  "a wide, bright toothy grin",
  "a dreamy, relaxed half-smile",
  "a cheeky tongue-out grin",
  "an amused raised eyebrow",
  "a calm, warm closed-lip smile",
];

const PORTRAITS: { scene: string; shot: string }[] = [
  { scene: "a gym, after a workout", shot: "a mirror selfie, phone in hand" },
  { scene: "the driver's seat of her car, sunlight through the window", shot: "a car selfie" },
  { scene: "a rooftop bar at sunset with the city behind her", shot: "a photo taken by a friend" },
  { scene: "a crowded music festival field, out of focus behind her", shot: "a candid selfie" },
  { scene: "her kitchen, holding a mug of coffee", shot: "a selfie" },
  { scene: "a bookstore aisle", shot: "a candid photo taken by a friend" },
  { scene: "a nightclub with colourful lights, flash on", shot: "a flash selfie" },
  { scene: "a snowy city street at night with warm shop lights", shot: "a selfie" },
  { scene: "a beach boardwalk in bright midday sun", shot: "a photo taken by a friend" },
  { scene: "her bathroom mirror, getting ready to go out", shot: "a mirror selfie" },
  { scene: "a park bench in autumn leaves", shot: "a candid photo" },
  { scene: "an art gallery with white walls", shot: "a photo taken by a friend" },
  { scene: "a cosy bar booth with neon signs", shot: "a flash photo" },
  { scene: "a hiking trail with a view of the valley", shot: "a selfie" },
  { scene: "her bed, lying on her side on white sheets", shot: "a selfie from above" },
  { scene: "a farmers market stall", shot: "a candid photo" },
];

const SWIM: { scene: string; outfit: string }[] = [
  { scene: "a tropical beach with turquoise water", outfit: "a black string bikini" },
  {
    scene: "a rooftop pool with the city skyline",
    outfit: "a white one-piece swimsuit with a deep neckline",
  },
  { scene: "a wooden dock on a mountain lake", outfit: "a red triangle bikini" },
  { scene: "a pool party lounger by a turquoise pool", outfit: "a leopard-print bikini" },
  { scene: "a rocky Mediterranean cove", outfit: "a terracotta ribbed bikini" },
  { scene: "the deck of a sailboat", outfit: "a navy and white striped bikini" },
  { scene: "a hotel infinity pool at sunset", outfit: "a metallic gold bikini" },
  { scene: "a surf beach with waves behind her", outfit: "a sporty neon-green bikini" },
];

const LINGERIE: { scene: string; outfit: string }[] = [
  {
    scene: "her bedroom in soft morning light, by a tall mirror",
    outfit: "a black lace bralette and high-waisted briefs",
  },
  { scene: "a hotel room with city lights through the window", outfit: "a red satin lingerie set" },
  { scene: "her bathroom mirror with warm lights", outfit: "a white lace lingerie set" },
  { scene: "a velvet armchair by a lamp", outfit: "a deep purple lace bodysuit" },
  { scene: "her bed with rumpled linen sheets", outfit: "a soft pink silk cami and shorts set" },
  { scene: "a sunlit loft bedroom", outfit: "an emerald-green lace bra and briefs" },
  {
    scene: "her dressing table with string lights",
    outfit: "a black mesh lingerie set with strappy details",
  },
];

const PHOTO_STYLES = [
  "candid iPhone photo in natural daylight, realistic skin texture, photorealistic, not airbrushed",
  "night photo with direct phone flash, slightly overexposed, realistic skin, photorealistic party-photo feel",
  "35mm film photo with soft grain and warm faded colours, photorealistic",
  "golden-hour photo with warm backlight and a soft lens flare, photorealistic, realistic skin",
  "crisp bright photo taken on a new phone, vivid colours, realistic skin texture, photorealistic",
  "moody low-light photo with soft shadows, realistic skin, photorealistic",
  "casual selfie straight off her phone, slight wide-angle lens, realistic skin, photorealistic",
];

/** FNV-1a: stable picks for the same woman. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** True for Elena (your main chat's woman): she keeps her own look. */
export const isElena = (p: Persona) => p.name.trim().toLowerCase() === character.name.toLowerCase();

/** Her own style, or null for Elena. */
export function personaStyle(p: Persona): PersonaStyle | null {
  if (isElena(p)) return null;
  const id = [p.name, p.age, p.ethnicity, p.hairColor, p.hairStyle, p.body, p.eyes]
    .join("|")
    .toLowerCase();
  const pick = <T>(list: readonly T[], salt: string): T =>
    list[hash(`${salt}:${id}`) % list.length]!;
  const look = pick(LOOKS, "look");
  const job = pick(JOBS, "job");
  return {
    aesthetic: look.aesthetic,
    outfit: look.outfit,
    casualScene: look.casualScene,
    makeup: pick(MAKEUP, "makeup"),
    feature: pick(FEATURES, "feature"),
    job,
    hobbies: `${pick(HOBBIES, "hobby1")} and ${pick(
      HOBBIES.filter((h) => h !== pick(HOBBIES, "hobby1")),
      "hobby2",
    )}`,
    city: pick(CITIES, "city"),
    quirk: pick(QUIRKS, "quirk"),
    expression: pick(EXPRESSIONS, "expression"),
    portrait: pick(PORTRAITS, "portrait"),
    swim: pick(SWIM, "swim"),
    lingerie: pick(LINGERIE, "lingerie"),
    photo: pick(PHOTO_STYLES, "photo"),
  };
}

/** The style line of her photo prompts. */
export function personaPhotoStyle(p: Persona | undefined): string {
  const s = p ? personaStyle(p) : null;
  return s ? s.photo : character.photoStyle;
}
