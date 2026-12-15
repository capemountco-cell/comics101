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
  /** What she wears in her main (card) photo. */
  outfit: string;
  /** What she wears in her casual profile photo: same style, different pieces. */
  casualOutfit: string;
  makeup: string;
  /** One distinguishing feature: freckles, a beauty mark, glasses, a piercing… */
  feature: string;
  job: string;
  hobbies: string;
  /** Where she lives. */
  city: string;
  /** A quirk or detail of her life she can bring up. */
  quirk: string;
  /** Her own version of her hairstyle (one of several per option, plus bangs or a parting). */
  hair: string;
  /** Her face and build, beyond the options: face shape, nose, lips, eye shape, height. */
  face: string;
  /** Her tattoos as specific designs and places (or none). */
  tattoo: string;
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

type Look = {
  aesthetic: string;
  /** Tops (or dresses, when no bottom goes with them) she might wear, any one of them. */
  tops: string[];
  bottoms: string[];
  /** Colours her clothes come in. */
  colours: string[];
  casualScene: string;
};

// Her outfit is put together from parts (colour, top, bottom), so no two women in a deck share
// one: 20 styles with thousands of combinations instead of a dozen fixed outfits.
export const LOOKS: Look[] = [
  {
    aesthetic: "edgy alt style: chunky boots, silver rings, ripped tights",
    tops: [
      "a cropped mesh long-sleeve top",
      "a leather corset top",
      "a ripped fishnet top under a tank",
      "an oversized flannel shirt tied at the waist",
    ],
    bottoms: [
      "a black pleated mini skirt",
      "black cargo pants with chains",
      "ripped black skinny jeans",
    ],
    colours: ["black", "deep burgundy", "charcoal", "blood-red"],
    casualScene: "outside a record store covered in gig posters",
  },
  {
    aesthetic: "preppy, polished style",
    tops: [
      "a striped button-down shirt",
      "a cropped tweed jacket over a tank",
      "a fitted polo shirt",
      "a ribbed knit vest over a T-shirt",
    ],
    bottoms: ["a tennis skirt", "tailored chino shorts", "a plaid A-line skirt"],
    colours: ["navy", "baby-blue", "hunter-green", "white"],
    casualScene: "a leafy university quad with old brick buildings",
  },
  {
    aesthetic: "boho free-spirit style: layered necklaces, woven bags",
    tops: [
      "an embroidered peasant blouse",
      "a crochet halter top",
      "a sheer kimono over a bralette",
      "an off-shoulder ruffled top",
    ],
    bottoms: ["wide palazzo pants", "a fringed suede skirt", "patchwork denim shorts"],
    colours: ["mustard", "rust", "sage", "terracotta"],
    casualScene: "a sunny flower market full of colour",
  },
  {
    aesthetic: "sporty gym-girl style",
    tops: [
      "a racerback sports bra",
      "a cropped zip-up track jacket",
      "a seamless long-sleeve crop top",
      "an oversized gym tank",
    ],
    bottoms: ["biker shorts", "high-waisted flare leggings", "loose joggers"],
    colours: ["lilac", "cobalt-blue", "coral", "heather-grey"],
    casualScene: "a bright modern gym with mirrors and weights",
  },
  {
    aesthetic: "glamorous going-out style: heels, statement earrings",
    tops: [
      "a one-shoulder bodycon dress",
      "a sequinned halter top",
      "a backless satin top",
      "a sheer ruched mini dress",
    ],
    bottoms: ["leather-look trousers", "a satin midi skirt with a slit", "a sequinned mini skirt"],
    colours: ["silver", "hot-pink", "champagne", "royal-blue"],
    casualScene: "a stylish cocktail bar with warm low lighting",
  },
  {
    aesthetic: "clean minimalist style in neutral tones",
    tops: [
      "an oversized linen shirt",
      "a fitted mock-neck top",
      "a cashmere crewneck",
      "a structured vest top",
    ],
    bottoms: ["wide-leg linen trousers", "a slip midi skirt", "straight-leg jeans"],
    colours: ["oatmeal", "taupe", "ivory", "stone-grey"],
    casualScene: "a quiet modern café with concrete walls and big windows",
  },
  {
    aesthetic: "streetwear style: sneakers, caps, crossbody bags",
    tops: [
      "an oversized graphic hoodie",
      "a cropped puffer jacket",
      "a boxy basketball jersey",
      "a zip-up windbreaker",
    ],
    bottoms: ["baggy parachute pants", "wide-leg carpenter jeans", "nylon track shorts"],
    colours: ["olive", "orange", "black and white", "teal"],
    casualScene: "a graffiti-covered city alley in afternoon sun",
  },
  {
    aesthetic: "retro 70s style",
    tops: [
      "a halter-neck jumpsuit",
      "a paisley wrap blouse",
      "a suede fringe vest over a tee",
      "a crochet tank",
    ],
    bottoms: ["high-waisted bell-bottoms", "corduroy flares", "a suede button-front mini skirt"],
    colours: ["burnt-orange", "chocolate-brown", "avocado-green", "golden-yellow"],
    casualScene: "next to a vintage car on a sunny boulevard",
  },
  {
    aesthetic: "soft cottagecore style",
    tops: [
      "a smocked milkmaid top",
      "a lace-trim cardigan over a cami",
      "a linen pinafore dress",
      "a ruffled prairie blouse",
    ],
    bottoms: ["a tiered maxi skirt", "a floral midi skirt", "high-waisted linen shorts"],
    colours: ["butter-yellow", "dusty-rose", "cream", "lavender"],
    casualScene: "a picnic blanket in a wildflower meadow",
  },
  {
    aesthetic: "sharp business-chic style",
    tops: [
      "a pinstripe waistcoat",
      "a silk pussy-bow blouse",
      "a cropped double-breasted blazer",
      "a fitted turtleneck",
    ],
    bottoms: ["a pencil skirt", "high-waisted cigarette trousers", "a pleated midi skirt"],
    colours: ["charcoal", "camel", "burgundy", "ivory"],
    casualScene: "a glass office lobby with a city view",
  },
  {
    aesthetic: "outdoorsy adventurer style",
    tops: [
      "a fitted thermal henley",
      "a puffer vest over a tank",
      "a flannel overshirt",
      "a technical half-zip",
    ],
    bottoms: ["hiking shorts", "slim cargo trousers", "a utility skort"],
    colours: ["forest-green", "rust", "sand", "slate-blue"],
    casualScene: "a mountain trail lookout with pine trees",
  },
  {
    aesthetic: "dark romantic goth style: lace, velvet, dark lipstick",
    tops: [
      "a lace-up velvet bodice",
      "a sheer lace blouse",
      "a high-neck Victorian-style top",
      "a cropped velvet cardigan",
    ],
    bottoms: ["a long layered tulle skirt", "a velvet mini skirt", "lace-trimmed flared trousers"],
    colours: ["black", "plum", "oxblood", "midnight-blue"],
    casualScene: "an old stone church courtyard at dusk",
  },
  {
    aesthetic: "Y2K pop style: butterfly clips, tinted glasses",
    tops: [
      "a halter-neck handkerchief top",
      "a velour zip hoodie",
      "a rhinestone tube top",
      "a ruched mesh top",
    ],
    bottoms: ["low-rise flared jeans", "a velour mini skirt", "cargo mini skirt"],
    colours: ["baby-pink", "lime-green", "sky-blue", "silver"],
    casualScene: "a neon-lit arcade",
  },
  {
    aesthetic: "artsy creative style: mixed prints, bold colours",
    tops: [
      "a colour-block knit sweater",
      "a mismatched-print button-up",
      "a hand-painted denim jacket over a tee",
      "an asymmetric wrap top",
    ],
    bottoms: [
      "wide-leg patterned trousers",
      "a bright pleated midi skirt",
      "paint-splattered overalls",
    ],
    colours: ["cobalt and red", "tangerine", "emerald", "magenta"],
    casualScene: "a sunlit art studio full of canvases",
  },
  {
    aesthetic: "coastal surfer style: sun-bleached, barefoot",
    tops: [
      "a cropped linen button-up",
      "a ribbed bikini-style tank",
      "a loose crochet cover-up",
      "a faded surf-brand tee",
    ],
    bottoms: ["frayed denim cut-offs", "a wrap sarong skirt", "loose linen drawstring shorts"],
    colours: ["seafoam", "white", "sun-faded coral", "turquoise"],
    casualScene: "a beach car park next to a van with surfboards",
  },
  {
    aesthetic: "old-money elegant style: pearls, loafers",
    tops: [
      "a fine-knit polo sweater",
      "a cable cardigan draped over a silk shell",
      "a crisp poplin shirt",
      "a boat-neck knit top",
    ],
    bottoms: [
      "pressed wide-leg trousers",
      "a pleated tennis-length skirt",
      "white tailored shorts",
    ],
    colours: ["navy", "cream", "pale-yellow", "forest-green"],
    casualScene: "the terrace of a country club overlooking a lawn",
  },
  {
    aesthetic: "rocker-chic style: leather, band merch, eyeliner",
    tops: [
      "a vintage band tank with cut-out sides",
      "a cropped leather biker jacket over a bralette",
      "a sheer black blouse",
      "a distressed muscle tee",
    ],
    bottoms: ["leather shorts", "skin-tight acid-wash jeans", "a zip-front denim skirt"],
    colours: ["black", "washed-grey", "red", "white"],
    casualScene: "backstage at a small music venue",
  },
  {
    aesthetic: "Parisian chic style: effortless, red lip",
    tops: [
      "a Breton striped top",
      "a silk camisole under a cropped blazer",
      "a square-neck puff-sleeve top",
      "a fine-knit cardigan buttoned up",
    ],
    bottoms: ["high-waisted straight jeans", "a bias-cut midi skirt", "cropped cigarette pants"],
    colours: ["navy and white", "red", "black", "cream"],
    casualScene: "a café terrace on a cobblestone street",
  },
  {
    aesthetic: "cosy homebody style: oversized knits, fuzzy socks",
    tops: [
      "an oversized chunky hoodie",
      "a slouchy off-shoulder sweatshirt",
      "a waffle-knit henley",
      "a fleece quarter-zip",
    ],
    bottoms: ["flared lounge pants", "sweat shorts", "ribbed knit joggers"],
    colours: ["mocha", "sage", "dusty-blue", "oat"],
    casualScene: "a cosy living room with fairy lights and a blanket",
  },
  {
    aesthetic: "festival raver style: glitter, body chains",
    tops: [
      "a metallic halter crop top",
      "a beaded bralette",
      "a holographic mesh top",
      "a fringe crop top",
    ],
    bottoms: ["sparkly hot shorts", "a holographic mini skirt", "flowing harem pants"],
    colours: ["iridescent", "neon-pink", "electric-blue", "gold"],
    casualScene: "a festival campsite with tents and flags",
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

/** Where she lives as a dating profile shows it: state or province code where one is used, else the city. */
const CITY_TAGS: Record<string, string> = {
  Austin: "TX, USA",
  Barcelona: "Barcelona, Spain",
  Melbourne: "VIC, Australia",
  Toronto: "ON, Canada",
  Miami: "FL, USA",
  Berlin: "Berlin, Germany",
  Seattle: "WA, USA",
  London: "London, UK",
  Chicago: "IL, USA",
  "San Diego": "CA, USA",
  Amsterdam: "Amsterdam, NL",
  Denver: "CO, USA",
  "New Orleans": "LA, USA",
  Brooklyn: "NY, USA",
  Vancouver: "BC, Canada",
  Nashville: "TN, USA",
  Copenhagen: "Copenhagen, Denmark",
  "Los Angeles": "CA, USA",
  Dublin: "Dublin, Ireland",
  Atlanta: "GA, USA",
};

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
  "a big open-mouthed laugh, eyes crinkled",
  "a soft, shy smile, glancing slightly away",
  "a confident one-sided smirk",
  "a serious, intense look straight into the lens",
  "a playful wink",
  "a wide, bright toothy grin",
  "a dreamy, relaxed half-smile, eyes half-closed",
  "an amused raised eyebrow",
  "a calm, warm closed-lip smile",
  "a surprised mid-laugh, hand near her mouth",
  "a sultry look over her shoulder",
  "lips slightly parted, a sleepy gaze",
  "a pout, lips pushed forward",
  "biting her lower lip, a teasing look",
  "a candid moment, looking off to the side, not at the camera",
  "a goofy scrunched-nose smile",
  "a relaxed neutral face, chin resting on her hand",
  "a soft smile while tucking hair behind her ear",
  "laughing with her head tilted back",
  "a cool, unbothered stare with no smile",
];

const SCENES = [
  "a gym, after a workout",
  "the driver's seat of her car, sunlight through the window",
  "a rooftop bar at sunset with the city behind her",
  "a crowded music festival field, out of focus behind her",
  "her kitchen, holding a mug of coffee",
  "a bookstore aisle",
  "a nightclub with colourful lights",
  "a snowy city street at night with warm shop lights",
  "a beach boardwalk in bright midday sun",
  "her bathroom mirror, getting ready to go out",
  "a park bench in autumn leaves",
  "an art gallery with white walls",
  "a cosy bar booth with neon signs",
  "a hiking trail with a view of the valley",
  "her bed, on white sheets",
  "a farmers market stall",
  "a train platform at golden hour",
  "a laundromat with rows of machines",
  "a ferris wheel cabin at a fairground",
  "a ramen bar counter with steam rising",
  "a hotel elevator with mirrored walls",
  "a rainy window seat in a café",
  "a botanical greenhouse full of plants",
  "the back of a taxi at night, city lights through the window",
  "a karaoke room with a microphone",
  "a vineyard at sunset",
  "a balcony with string lights",
  "a bowling alley with glowing lanes",
  "a supermarket aisle, holding a basket",
  "a dock on a lake at dawn",
  "a crowded subway car",
  "a tattoo-studio waiting room",
];

const SHOTS = [
  "an arm's-length selfie",
  "a car selfie",
  "a photo taken by a friend",
  "a candid selfie",
  "a selfie",
  "a candid photo taken by a friend, mid-moment",
  "a flash selfie",
  "a high-angle selfie",
  "a low-angle photo taken by a friend",
  "a photo taken from across the room",
];

const SWIM_SCENES = [
  "a tropical beach with turquoise water",
  "a rooftop pool with the city skyline",
  "a wooden dock on a mountain lake",
  "a pool party lounger by a turquoise pool",
  "a rocky Mediterranean cove",
  "the deck of a sailboat",
  "a hotel infinity pool at sunset",
  "a surf beach with waves behind her",
  "a hot spring surrounded by rocks",
  "a backyard pool with an inflatable flamingo",
  "a black-sand volcanic beach",
  "a waterfall swimming hole in the jungle",
];
const SWIM_STYLES = [
  "string bikini",
  "high-waisted bikini",
  "one-piece swimsuit with a deep neckline",
  "triangle bikini",
  "bandeau bikini",
  "ribbed bikini",
  "cut-out one-piece",
  "sporty bikini",
  "halter bikini",
  "underwire bikini",
];
const SWIM_COLOURS = [
  "black",
  "red",
  "white",
  "leopard-print",
  "terracotta",
  "navy and white striped",
  "metallic gold",
  "neon-green",
  "baby-blue",
  "hot-pink",
  "olive",
  "cherry-print",
  "lilac",
  "tie-dye",
];

const LINGERIE_SCENES = [
  "her bedroom in soft morning light, by a tall mirror",
  "a hotel room with city lights through the window",
  "her bathroom mirror with warm lights",
  "a velvet armchair by a lamp",
  "her bed with rumpled linen sheets",
  "a sunlit loft bedroom",
  "her dressing table with string lights",
  "a walk-in closet with a full-length mirror",
  "a window seat with sheer curtains",
  "a dim room lit by candles",
];
const LINGERIE_STYLES = [
  "lace bralette and high-waisted briefs",
  "satin lingerie set",
  "lace bodysuit",
  "silk cami and shorts set",
  "mesh lingerie set with strappy details",
  "balconette bra and matching briefs",
  "sheer babydoll",
  "corset-style lingerie top with briefs",
  "cotton bralette and boyshorts set",
];
const LINGERIE_COLOURS = [
  "black",
  "red",
  "white",
  "deep purple",
  "soft pink",
  "emerald-green",
  "champagne",
  "navy",
  "leopard-print",
  "baby-blue",
  "burgundy",
];

// Each hairstyle option has its own versions, so "braids" isn't always two long pigtail braids.
const HAIR_VERSIONS: Record<string, string[]> = {
  ponytail: [
    "a high sleek ponytail",
    "a low messy ponytail with loose strands",
    "a claw-clipped twist",
    "a slicked-back low bun",
    "a bubble ponytail",
    "a half-up ponytail with the rest down",
  ],
  "long-straight": [
    "long straight hair, middle part",
    "long straight hair tucked behind her ears",
    "long straight hair with face-framing layers",
    "long glossy hair swept over one shoulder",
    "long straight hair with a deep side part",
  ],
  "long-wavy": [
    "long loose beach waves",
    "long waves pinned back on one side",
    "long soft curls at the ends",
    "long tousled waves in a half-up clip",
    "long glossy blow-out waves",
    "long wavy hair with curtain bangs",
  ],
  curly: [
    "big voluminous curls",
    "tight coily curls in a round shape",
    "shoulder-length ringlets",
    "curly hair piled up in a high puff",
    "loose curls with a defined side part",
    "curly shag with bangs",
  ],
  bob: [
    "a sleek chin-length bob",
    "a choppy textured bob",
    "a blunt bob with straight bangs",
    "a wavy shoulder-length lob",
    "an asymmetric bob",
    "a curly bob",
  ],
  braids: [
    "long box braids",
    "a single French braid down her back",
    "a braided crown",
    "two short Dutch braids",
    "a loose fishtail braid over one shoulder",
    "knotless braids in a high bun",
  ],
};
const FRINGES = [
  "",
  "",
  "",
  "with curtain bangs",
  "with wispy bangs",
  "with a few loose face-framing strands",
  "with baby hairs laid at the edges",
];

// Her face, put together from parts, so women of the same ethnicity don't share one face.
const FACE_SHAPES = [
  "an oval face",
  "a round face with full cheeks",
  "a heart-shaped face",
  "a square jawline",
  "a long, narrow face",
  "high, sharp cheekbones",
  "a soft, wide face",
  "a diamond-shaped face",
];
const NOSES = [
  "a small button nose",
  "a straight, narrow nose",
  "a slightly upturned nose",
  "a strong aquiline nose",
  "a wide, soft nose",
  "a nose with a gentle bump on the bridge",
];
const LIPS = [
  "thin lips",
  "full, pouty lips",
  "a wide mouth",
  "a defined cupid's bow",
  "a fuller bottom lip",
  "small, heart-shaped lips",
];
const EYES_SHAPE = [
  "almond-shaped eyes",
  "big round eyes",
  "hooded eyes",
  "upturned cat eyes",
  "deep-set eyes",
  "wide-set eyes",
  "downturned, sleepy eyes",
];
const BUILDS = [
  "petite and short",
  "tall with long legs",
  "average height",
  "short and curvy",
  "tall and broad-shouldered",
];

// A tattoo of her own (only when she has tattoos): one design in one place, never the same set.
const TATTOO_DESIGNS = [
  "a tiny crescent moon",
  "a small snake",
  "a single rose",
  "a butterfly",
  "a line of roman numerals",
  "a little cherry",
  "a dagger",
  "a sun and moon",
  "a koi fish",
  "a swallow",
  "a small star cluster",
  "a vine of ivy",
  "a tiny heart outline",
  "a lightning bolt",
  "a peony",
  "a scorpion",
  "a little ghost",
  "an evil eye",
];
const TATTOO_SPOTS = [
  "behind her ear",
  "on her inner wrist",
  "on her ankle",
  "on her collarbone",
  "on her shoulder blade",
  "on her ribs",
  "on her upper arm",
  "on her hip",
  "on the back of her neck",
  "on her forearm",
];
const BIG_TATTOOS = [
  "a full colourful floral sleeve on her left arm",
  "a large black-and-grey dragon down her thigh",
  "a traditional-style tiger on her forearm and stars on her shoulder",
  "a big moth across her sternum",
  "a Japanese wave half-sleeve on her right arm",
  "an ornamental mandala on her upper back and shoulder",
  "a patchwork of old-school flash tattoos on both arms",
  "a large snake winding up her calf and a rose on her hand",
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

/** "a red top", "an olive top". */
const withArticle = (phrase: string) => `${/^[aeiou]/i.test(phrase) ? "an" : "a"} ${phrase}`;

/** FNV-1a plus a final mix: stable picks for the same woman, independent from pick to pick. */
export function styleHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // FNV-1a alone leaves the low bits of similar strings related; this spreads them out.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Her two outfits (card photo, casual photo), for the deck's no-repeats rule. Elena has none. */
export function personaOutfits(p: Persona): string[] {
  const s = personaStyle(p);
  return s ? [s.outfit, s.casualOutfit] : [];
}

/** Her casual outfit: never the same as her card outfit (tries "casual", "casual2", …). */
function casualOutfit(outfit: string, outfitFor: (salt: string) => string): string {
  for (let i = 1; i <= 8; i++) {
    const o = outfitFor(i === 1 ? "casual" : `casual${i}`);
    if (o !== outfit) return o;
  }
  return outfitFor("casual");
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
    list[styleHash(`${salt}:${id}`) % list.length]!;
  const look = pick(LOOKS, "look");
  const job = pick(JOBS, "job");
  /** One outfit from her style's parts; a different salt gives her a second outfit. */
  const outfitFor = (salt: string) => {
    const top = pick(look.tops, `top${salt}`).replace(/^an? /, "");
    const colour = pick(look.colours, `colour${salt}`);
    return /dress|jumpsuit/.test(top)
      ? withArticle(`${colour} ${top}`)
      : `${withArticle(`${colour} ${top}`)} and ${pick(look.bottoms, `bottom${salt}`)}`;
  };
  const outfit = outfitFor("");
  const tattoo =
    p.tattoos === "none"
      ? "no tattoos anywhere on her skin"
      : p.tattoos === "several"
        ? `tattoos: ${pick(BIG_TATTOOS, "bigtattoo")}`
        : `one small fine-line tattoo: ${pick(TATTOO_DESIGNS, "tattoo")} ${pick(TATTOO_SPOTS, "tattoospot")}, no other tattoos`;
  return {
    aesthetic: look.aesthetic,
    outfit,
    casualOutfit: casualOutfit(outfit, outfitFor),
    casualScene: look.casualScene,
    hair: [
      pick(HAIR_VERSIONS[p.hairStyle] ?? HAIR_VERSIONS["long-wavy"]!, "hair"),
      pick(FRINGES, "fringe"),
    ]
      .filter(Boolean)
      .join(" "),
    face: `${pick(FACE_SHAPES, "face")}, ${pick(NOSES, "nose")}, ${pick(LIPS, "lips")}, ${pick(EYES_SHAPE, "eyeshape")}, ${pick(BUILDS, "build")}`,
    tattoo,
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
    portrait: { scene: pick(SCENES, "scene"), shot: pick(SHOTS, "shot") },
    swim: {
      scene: pick(SWIM_SCENES, "swimscene"),
      outfit: withArticle(`${pick(SWIM_COLOURS, "swimcolour")} ${pick(SWIM_STYLES, "swimstyle")}`),
    },
    lingerie: {
      scene: pick(LINGERIE_SCENES, "lingeriescene"),
      outfit: withArticle(
        `${pick(LINGERIE_COLOURS, "lingeriecolour")} ${pick(LINGERIE_STYLES, "lingeriestyle")}`,
      ),
    },
    photo: pick(PHOTO_STYLES, "photo"),
  };
}

/** Her city on its own ("Copenhagen"): Lisbon for Elena. */
export function personaCity(p: Persona): string {
  return personaStyle(p)?.city ?? "Lisbon";
}

/** Where she lives, for her card ("NY, USA"): the same city she tells you about in chat. */
export function personaLocation(p: Persona): string {
  const city = personaStyle(p)?.city;
  return city ? (CITY_TAGS[city] ?? city) : "Lisbon, Portugal";
}

/** A fresh expression for one of her photos (each photo has its own, not one face throughout). */
export function personaExpression(p: Persona, photo: string): string {
  const id = [p.name, p.age, p.ethnicity, p.hairColor, photo].join("|").toLowerCase();
  return EXPRESSIONS[styleHash(`expr:${id}`) % EXPRESSIONS.length]!;
}

/** The style line of her photo prompts. */
export function personaPhotoStyle(p: Persona | undefined): string {
  const s = p ? personaStyle(p) : null;
  return s ? s.photo : character.photoStyle;
}
