import Foundation
import UIKit

/// Her voice (ElevenLabs), mirroring src/lib/voices.ts: every woman, call, voicemail and voice
/// note speaks as Hope ("Smooth talker").
enum Voices {
    static let defaultId = "WAhoMTNdLdMoq1j3wf3I"
    static let all: [(id: String, name: String)] = [(defaultId, "Hope")]
    static func name(_ id: String?) -> String { "Hope" }
}

/// Discover, mirroring src/lib/discover.ts: card 1 is the main chat's woman; after her comes an
/// endless deck of random mixes of the "Customize her" options, dealt 11 at a time as you swipe.
enum Discover {
    static let deckSize = 12
    static let batchSize = deckSize - 1
    /// Deal the next batch when this few unseen faces are left.
    static let dealMoreAt = 4
    static let filterKeys: [PersonaKey] = [.age, .ethnicity, .hairColor, .body, .personality]
    static let photoKinds = ["bikini", "lingerie", "casual"]
    static let photoLabels = [
        "bikini": "Bikini · outdoors", "lingerie": "Lingerie · indoors", "casual": "Casual · outdoors",
    ]

    static let names: [String: [String]] = [
        "nordic": ["Freya", "Astrid", "Ingrid", "Linnea", "Saga", "Elsa", "Sigrid", "Maja", "Tuva", "Ebba", "Liv", "Signe", "Alva", "Hedda", "Runa", "Selma"],
        "european": ["Chloe", "Sienna", "Giulia", "Camille", "Nina", "Ruby", "Tessa", "Lena", "Clara", "Elodie", "Marta", "Ines", "Greta", "Alice", "Daria", "Bianca"],
        "latina": ["Sofia", "Valentina", "Camila", "Lucia", "Mariana", "Paola", "Ximena", "Daniela", "Renata", "Gabriela", "Isabela", "Catalina", "Luna", "Alejandra", "Fernanda", "Carolina"],
        "black": ["Maya", "Imani", "Zuri", "Amara", "Nia", "Kayla", "Ayana", "Jada", "Nala", "Adaeze", "Simone", "Kiara", "Sade", "Tiana", "Ebony", "Chioma"],
        "east-asian": ["Aiko", "Mei", "Yuna", "Hana", "Jia", "Sora", "Mina", "Rin", "Xiu", "Seo-yeon", "Mai", "Lan", "Haruka", "Ji-woo", "Ling", "Emi"],
        "south-asian": ["Priya", "Anika", "Riya", "Meera", "Isha", "Tara", "Kavya", "Diya", "Nisha", "Aanya", "Sana", "Pooja", "Zara", "Rhea", "Leela", "Asha"],
        "middle-eastern": ["Layla", "Yasmin", "Nour", "Leila", "Dalia", "Sahar", "Rania", "Mira", "Farah", "Lina", "Salma", "Hala", "Amira", "Dina", "Reem", "Noor"],
        "mixed": ["Jade", "Skye", "Aaliyah", "Kira", "Zoe", "Naomi", "Leah", "Mila", "Aria", "Nadia", "Sasha", "Tia", "Gia", "Rosa", "Eden", "Raya"],
    ]

    /// Deterministic random numbers from a seed (xorshift, as on the web).
    struct Seeded {
        var s: UInt32
        init(_ seed: UInt32) { s = seed == 0 ? 1 : seed }
        mutating func next() -> Double {
            s ^= s << 13
            s ^= s >> 17
            s ^= s << 5
            return Double(s) / 4_294_967_296
        }
        mutating func pick<T>(_ list: [T]) -> T { list[min(list.count - 1, Int(next() * Double(list.count)))] }
    }

    /// Weighted options so a deck has a real mix of body types (same shares as the web app).
    static let weights: [PersonaKey: [String: Double]] = [
        .age: ["21-25": 0.34, "26-30": 0.34, "31-35": 0.2, "36-45": 0.12],
        .bust: ["medium": 0.4, "large": 0.35, "very-large": 0.15, "huge": 0.1],
        .tattoos: ["none": 0.55, "small": 0.3, "several": 0.15],
        .hairStyle: ["ponytail": 0.14, "long-straight": 0.2, "long-wavy": 0.22, "curly": 0.17, "bob": 0.17, "braids": 0.1],
    ]

    static func pickWeighted(_ key: PersonaKey, _ ids: [String], _ r: inout Seeded) -> String {
        guard let w = weights[key] else { return r.pick(ids) }
        var x = r.next()
        for id in ids {
            x -= w[id] ?? 0
            if x < 0 { return id }
        }
        return ids[ids.count - 1]
    }

    static func randomPersona(_ r: inout Seeded, filters: [PersonaKey: String], taken: [String], outfits: Set<String> = []) -> Persona {
        var values: [PersonaKey: String] = [:]
        for key in PersonaKey.allCases {
            let ids = key.options.map(\.id)
            if let fixed = filters[key], ids.contains(fixed) { values[key] = fixed } else { values[key] = pickWeighted(key, ids, &r) }
        }
        values[.relationship] = "stranger"
        let all = names[values[.ethnicity]!] ?? names["european"]!
        let pool = all.filter { !taken.contains($0) }
        // No two women in a deck wear the same earrings (her jewellery comes from her name).
        let worn = Set(taken.map { Persona.jewelryFor($0).ears })
        let fresh = pool.filter { !worn.contains(Persona.jewelryFor($0).ears) }
        // Nor the same outfit (from her name and look).
        let unworn = fresh.filter { n in outfitsOf(Persona(name: n, values: values)).allSatisfy { !outfits.contains($0) } }
        return Persona(name: r.pick(!unworn.isEmpty ? unworn : !fresh.isEmpty ? fresh : pool.isEmpty ? all : pool), values: values)
    }

    /// A batch of 11 new faces. The first (from 1) is cards 2-12; later batches continue the
    /// numbering, with recent names kept out (same numbers as the web app).
    static func buildDeck(seed: UInt32, filters: [PersonaKey: String], defaultName: String = "", from: Int = 1, taken recent: [String] = []) -> [Card] {
        var r = Seeded(from == 1 ? seed : seed ^ (UInt32(truncatingIfNeeded: from) &* 2_654_435_761))
        var taken = [defaultName] + recent.suffix(20)
        var outfits = Set<String>()
        return (from..<(from + batchSize)).map { i in
            let p = randomPersona(&r, filters: filters, taken: taken, outfits: outfits)
            taken.append(p.name)
            outfits.formUnion(outfitsOf(p))
            return Card(id: "\(String(seed, radix: 36))-\(i)", order: i + 1, persona: p, voice: Voices.defaultId)
        }
    }

    /// The two chips on her card: ethnicity and where she lives ("NY, USA"), like the web.
    static func tags(_ p: Persona) -> (String, String) { (p.pick(.ethnicity).label, location(p)) }

    /// Her cities, in the web's order (lib/persona-style CITIES), with how a dating profile shows them.
    static let cities: [(String, String)] = [
        ("Austin", "TX, USA"), ("Barcelona", "Barcelona, Spain"), ("Melbourne", "VIC, Australia"),
        ("Toronto", "ON, Canada"), ("Miami", "FL, USA"), ("Berlin", "Berlin, Germany"), ("Seattle", "WA, USA"),
        ("London", "London, UK"), ("Chicago", "IL, USA"), ("San Diego", "CA, USA"), ("Amsterdam", "Amsterdam, NL"),
        ("Denver", "CO, USA"), ("New Orleans", "LA, USA"), ("Brooklyn", "NY, USA"), ("Vancouver", "BC, Canada"),
        ("Nashville", "TN, USA"), ("Copenhagen", "Copenhagen, Denmark"), ("Los Angeles", "CA, USA"),
        ("Dublin", "Dublin, Ireland"), ("Atlanta", "GA, USA"),
    ]

    /// Where she lives: the same city the server gives her in chat (personaStyle's "city" pick).
    static func location(_ p: Persona) -> String {
        if p.name.trimmingCharacters(in: .whitespaces).lowercased() == Persona.default.name.lowercased() { return "Lisbon, Portugal" }
        let id = [p.name, p[.age], p[.ethnicity], p[.hairColor], p[.hairStyle], p[.body], p[.eyes]]
            .joined(separator: "|").lowercased()
        return cities[Int(styleHash("city:\(id)") % UInt32(cities.count))].1
    }

    /// Her two outfits, card photo and casual photo (lib/persona-style personaOutfits): the
    /// deck never repeats one. Same parts and hash as the web app; Elena has none.
    static func outfitsOf(_ p: Persona) -> [String] {
        if p.name.trimmingCharacters(in: .whitespaces).lowercased() == Persona.default.name.lowercased() { return [] }
        let id = [p.name, p[.age], p[.ethnicity], p[.hairColor], p[.hairStyle], p[.body], p[.eyes]]
            .joined(separator: "|").lowercased()
        func pick(_ list: [String], _ salt: String) -> String { list[Int(styleHash("\(salt):\(id)") % UInt32(list.count))] }
        func withArticle(_ s: String) -> String { ("aeiouAEIOU".contains(s.first ?? "x") ? "an " : "a ") + s }
        let look = looks[Int(styleHash("look:\(id)") % UInt32(looks.count))]
        func outfitFor(_ salt: String) -> String {
            var top = pick(look.tops, "top\(salt)")
            if top.hasPrefix("an ") { top.removeFirst(3) } else if top.hasPrefix("a ") { top.removeFirst(2) }
            let colour = pick(look.colours, "colour\(salt)")
            if top.contains("dress") || top.contains("jumpsuit") { return withArticle("\(colour) \(top)") }
            return "\(withArticle("\(colour) \(top)")) and \(pick(look.bottoms, "bottom\(salt)"))"
        }
        let outfit = outfitFor("")
        var casual = outfitFor("casual")
        for i in 2...8 where casual == outfit { casual = outfitFor("casual\(i)") }
        if casual == outfit { casual = outfitFor("casual") }
        return [outfit, casual]
    }

    static let looks: [(tops: [String], bottoms: [String], colours: [String])] = [
        (tops: [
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
         colours: [
            "black",
            "deep burgundy",
            "charcoal",
            "blood-red",
        ]),
        (tops: [
            "a striped button-down shirt",
            "a cropped tweed jacket over a tank",
            "a fitted polo shirt",
            "a ribbed knit vest over a T-shirt",
        ],
         bottoms: [
            "a tennis skirt",
            "tailored chino shorts",
            "a plaid A-line skirt",
        ],
         colours: [
            "navy",
            "baby-blue",
            "hunter-green",
            "white",
        ]),
        (tops: [
            "an embroidered peasant blouse",
            "a crochet halter top",
            "a sheer kimono over a bralette",
            "an off-shoulder ruffled top",
        ],
         bottoms: [
            "wide palazzo pants",
            "a fringed suede skirt",
            "patchwork denim shorts",
        ],
         colours: [
            "mustard",
            "rust",
            "sage",
            "terracotta",
        ]),
        (tops: [
            "a racerback sports bra",
            "a cropped zip-up track jacket",
            "a seamless long-sleeve crop top",
            "an oversized gym tank",
        ],
         bottoms: [
            "biker shorts",
            "high-waisted flare leggings",
            "loose joggers",
        ],
         colours: [
            "lilac",
            "cobalt-blue",
            "coral",
            "heather-grey",
        ]),
        (tops: [
            "a one-shoulder bodycon dress",
            "a sequinned halter top",
            "a backless satin top",
            "a sheer ruched mini dress",
        ],
         bottoms: [
            "leather-look trousers",
            "a satin midi skirt with a slit",
            "a sequinned mini skirt",
        ],
         colours: [
            "silver",
            "hot-pink",
            "champagne",
            "royal-blue",
        ]),
        (tops: [
            "an oversized linen shirt",
            "a fitted mock-neck top",
            "a cashmere crewneck",
            "a structured vest top",
        ],
         bottoms: [
            "wide-leg linen trousers",
            "a slip midi skirt",
            "straight-leg jeans",
        ],
         colours: [
            "oatmeal",
            "taupe",
            "ivory",
            "stone-grey",
        ]),
        (tops: [
            "an oversized graphic hoodie",
            "a cropped puffer jacket",
            "a boxy basketball jersey",
            "a zip-up windbreaker",
        ],
         bottoms: [
            "baggy parachute pants",
            "wide-leg carpenter jeans",
            "nylon track shorts",
        ],
         colours: [
            "olive",
            "orange",
            "black and white",
            "teal",
        ]),
        (tops: [
            "a halter-neck jumpsuit",
            "a paisley wrap blouse",
            "a suede fringe vest over a tee",
            "a crochet tank",
        ],
         bottoms: [
            "high-waisted bell-bottoms",
            "corduroy flares",
            "a suede button-front mini skirt",
        ],
         colours: [
            "burnt-orange",
            "chocolate-brown",
            "avocado-green",
            "golden-yellow",
        ]),
        (tops: [
            "a smocked milkmaid top",
            "a lace-trim cardigan over a cami",
            "a linen pinafore dress",
            "a ruffled prairie blouse",
        ],
         bottoms: [
            "a tiered maxi skirt",
            "a floral midi skirt",
            "high-waisted linen shorts",
        ],
         colours: [
            "butter-yellow",
            "dusty-rose",
            "cream",
            "lavender",
        ]),
        (tops: [
            "a pinstripe waistcoat",
            "a silk pussy-bow blouse",
            "a cropped double-breasted blazer",
            "a fitted turtleneck",
        ],
         bottoms: [
            "a pencil skirt",
            "high-waisted cigarette trousers",
            "a pleated midi skirt",
        ],
         colours: [
            "charcoal",
            "camel",
            "burgundy",
            "ivory",
        ]),
        (tops: [
            "a fitted thermal henley",
            "a puffer vest over a tank",
            "a flannel overshirt",
            "a technical half-zip",
        ],
         bottoms: [
            "hiking shorts",
            "slim cargo trousers",
            "a utility skort",
        ],
         colours: [
            "forest-green",
            "rust",
            "sand",
            "slate-blue",
        ]),
        (tops: [
            "a lace-up velvet bodice",
            "a sheer lace blouse",
            "a high-neck Victorian-style top",
            "a cropped velvet cardigan",
        ],
         bottoms: [
            "a long layered tulle skirt",
            "a velvet mini skirt",
            "lace-trimmed flared trousers",
        ],
         colours: [
            "black",
            "plum",
            "oxblood",
            "midnight-blue",
        ]),
        (tops: [
            "a halter-neck handkerchief top",
            "a velour zip hoodie",
            "a rhinestone tube top",
            "a ruched mesh top",
        ],
         bottoms: [
            "low-rise flared jeans",
            "a velour mini skirt",
            "cargo mini skirt",
        ],
         colours: [
            "baby-pink",
            "lime-green",
            "sky-blue",
            "silver",
        ]),
        (tops: [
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
         colours: [
            "cobalt and red",
            "tangerine",
            "emerald",
            "magenta",
        ]),
        (tops: [
            "a cropped linen button-up",
            "a ribbed bikini-style tank",
            "a loose crochet cover-up",
            "a faded surf-brand tee",
        ],
         bottoms: [
            "frayed denim cut-offs",
            "a wrap sarong skirt",
            "loose linen drawstring shorts",
        ],
         colours: [
            "seafoam",
            "white",
            "sun-faded coral",
            "turquoise",
        ]),
        (tops: [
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
         colours: [
            "navy",
            "cream",
            "pale-yellow",
            "forest-green",
        ]),
        (tops: [
            "a vintage band tank with cut-out sides",
            "a cropped leather biker jacket over a bralette",
            "a sheer black blouse",
            "a distressed muscle tee",
        ],
         bottoms: [
            "leather shorts",
            "skin-tight acid-wash jeans",
            "a zip-front denim skirt",
        ],
         colours: [
            "black",
            "washed-grey",
            "red",
            "white",
        ]),
        (tops: [
            "a Breton striped top",
            "a silk camisole under a cropped blazer",
            "a square-neck puff-sleeve top",
            "a fine-knit cardigan buttoned up",
        ],
         bottoms: [
            "high-waisted straight jeans",
            "a bias-cut midi skirt",
            "cropped cigarette pants",
        ],
         colours: [
            "navy and white",
            "red",
            "black",
            "cream",
        ]),
        (tops: [
            "an oversized chunky hoodie",
            "a slouchy off-shoulder sweatshirt",
            "a waffle-knit henley",
            "a fleece quarter-zip",
        ],
         bottoms: [
            "flared lounge pants",
            "sweat shorts",
            "ribbed knit joggers",
        ],
         colours: [
            "mocha",
            "sage",
            "dusty-blue",
            "oat",
        ]),
        (tops: [
            "a metallic halter crop top",
            "a beaded bralette",
            "a holographic mesh top",
            "a fringe crop top",
        ],
         bottoms: [
            "sparkly hot shorts",
            "a holographic mini skirt",
            "flowing harem pants",
        ],
         colours: [
            "iridescent",
            "neon-pink",
            "electric-blue",
            "gold",
        ]),
    ]

    /// The web's FNV-1a plus final mix (lib/persona-style hash), over UTF-16 like JavaScript.
    static func styleHash(_ s: String) -> UInt32 {
        var h: UInt32 = 0x811c9dc5
        for u in s.utf16 { h ^= UInt32(u); h = h &* 0x01000193 }
        h ^= h >> 16; h = h &* 0x85ebca6b
        h ^= h >> 13; h = h &* 0xc2b2ae35
        h ^= h >> 16
        return h
    }

    /// Her city on its own ("Copenhagen"): Lisbon for Elena.
    static func city(_ p: Persona) -> String {
        if p.name.trimmingCharacters(in: .whitespaces).lowercased() == Persona.default.name.lowercased() { return "Lisbon" }
        let id = [p.name, p[.age], p[.ethnicity], p[.hairColor], p[.hairStyle], p[.body], p[.eyes]]
            .joined(separator: "|").lowercased()
        return cities[Int(styleHash("city:\(id)") % UInt32(cities.count))].0
    }

    /// Her first message once you match: in her personality's voice, picked per woman (most
    /// name her city) so two matches of the same personality rarely open the same way. Same
    /// lines and pick as the web app (matchOpener).
    static func opener(_ p: Persona) -> String {
        let town = Self.city(p)
        let lines: [String: [String]] = [
            "flirty": [
                "well hello you 😏 I'm \(p.name). I was hoping you'd swipe right… so what gave it away, my smile?",
                "ok you have my attention 😏 \(p.name), \(town). your move, what are you up to tonight?",
                "finally 😌 I'm \(p.name). I've been waiting for someone worth messaging in \(town). is that you?",
                "hey trouble 😘 \(p.name) here. say something that makes me glad I liked you back",
            ],
            "sweet": [
                "hiii, I'm \(p.name) 😊 you liked me and honestly it made my day. how's yours going?",
                "hi! \(p.name) here 🌸 it's a cosy night in \(town) and you just made it better. how are you?",
                "aww a match 🥰 I'm \(p.name). tell me one good thing that happened to you today?",
                "hey you 😊 I'm \(p.name) from \(town). I'm so glad we matched, what's your name?",
            ],
            "bold": [
                "\(p.name) here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉",
                "I'm \(p.name), I live in \(town) and I don't do boring small talk 😉 what's the most spontaneous thing you've done?",
                "ok, \(p.name) here 🔥 I liked you first in my head. so, are you as fun as your photos suggest?",
                "\(p.name). \(town). zero patience for 'hey' 😏 give me your best line",
            ],
            "shy": [
                "hi… I'm \(p.name) 🙈 I don't usually message first but you seemed nice. how are you?",
                "um hi 🙈 \(p.name) here. I almost didn't send this… how's your day?",
                "hey… I'm \(p.name), from \(town) ☺️ I'm better at listening than talking, so tell me about you?",
                "hi 🙈 I'm \(p.name). sorry if I'm a bit quiet at first. what are you doing right now?",
            ],
            "witty": [
                "so you liked my profile. bold move 😌 I'm \(p.name). impress me with your best opening line",
                "\(p.name) here 😌 statistically one of us had to message first. lucky you, it's me",
                "I'm \(p.name), \(town)'s most qualified judge of first messages 🧐 go on, I'm grading",
                "hi, I'm \(p.name) 😌 rate my profile out of 10, and be honest, I'll know",
            ],
        ]
        let options = lines[p[.personality]] ?? lines["flirty"]!
        let id = [p.name, p[.age], p[.ethnicity], p[.hairColor], p[.hairStyle], p[.body], p[.eyes]]
            .joined(separator: "|").lowercased()
        return options[Int(styleHash("opener:\(id)") % UInt32(options.count))]
    }

    /// The one opener each personality used to have, so older chats can get their own.
    static func legacyOpener(_ p: Persona) -> String {
        let first: [String: String] = [
            "flirty": "well hello you 😏 I'm \(p.name). I was hoping you'd swipe right… so what gave it away, my smile?",
            "sweet": "hiii, I'm \(p.name) 😊 you liked me and honestly it made my day. how's yours going?",
            "bold": "\(p.name) here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉",
            "shy": "hi… I'm \(p.name) 🙈 I don't usually message first but you seemed nice. how are you?",
            "witty": "so you liked my profile. bold move 😌 I'm \(p.name). impress me with your best opening line",
        ]
        return first[p[.personality]] ?? first["flirty"]!
    }
}

/// One woman in the deck. Her images live in files next to the deck (see DeckStore).
struct Card: Codable, Identifiable, Equatable {
    enum Status: String, Codable { case new, liked, passed }
    var id: String
    var order: Int
    var persona: Persona
    var voice: String
    var sig: String?
    var blurb: String?
    var hasPortrait = false
    var photos: [String] = []
    var helloTranscript: String?
    var hasHello = false
    var status: Status = .new
    var decidedAt: Double?

    static let mainId = "main"
    var isMain: Bool { id == Card.mainId }
}

/// The deck on this phone (Application Support/discover). Only AI-made content is kept here;
/// chats with matches live in their own encrypted vaults.
struct DeckStore {
    struct Meta: Codable {
        var seed: UInt32
        var filters: [String: String]
        var main: Card.Status = .new
    }

    let dir: URL

    init(base: URL = Vault.baseURL) {
        dir = base.deletingLastPathComponent().appendingPathComponent("discover", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    private var metaURL: URL { dir.appendingPathComponent("deck.json") }
    private var cardsURL: URL { dir.appendingPathComponent("cards.json") }

    func file(_ cardId: String, _ kind: String) -> URL {
        dir.appendingPathComponent("\(cardId.filter { $0.isLetter || $0.isNumber || $0 == "-" })-\(kind).bin")
    }

    func data(_ cardId: String, _ kind: String) -> Data? { try? Data(contentsOf: file(cardId, kind)) }
    func image(_ cardId: String, _ kind: String) -> UIImage? { data(cardId, kind).flatMap(UIImage.init(data:)) }
    func put(_ data: Data, _ cardId: String, _ kind: String) {
        try? data.write(to: file(cardId, kind), options: [.atomic, .completeFileProtection])
    }

    func loadCards() -> [Card] {
        (try? Data(contentsOf: cardsURL)).flatMap { try? JSONDecoder().decode([Card].self, from: $0) } ?? []
    }

    func saveCards(_ cards: [Card]) {
        if let d = try? JSONEncoder().encode(cards) { try? d.write(to: cardsURL, options: .atomic) }
    }

    func loadMeta() -> Meta? {
        (try? Data(contentsOf: metaURL)).flatMap { try? JSONDecoder().decode(Meta.self, from: $0) }
    }

    func saveMeta(_ m: Meta) {
        if let d = try? JSONEncoder().encode(m) { try? d.write(to: metaURL, options: .atomic) }
    }

    /// Deals a new deck: women you liked stay (they're your matches); the rest of the old deck goes.
    func newDeck(filters: [PersonaKey: String]) -> (Meta, [Card]) {
        let old = loadCards()
        for c in old where c.status != .liked && !c.isMain {
            for k in ["portrait", "hello"] + Discover.photoKinds { try? FileManager.default.removeItem(at: file(c.id, k)) }
        }
        let seed = UInt32.random(in: 1...2_000_000_000)
        let meta = Meta(seed: seed, filters: Dictionary(uniqueKeysWithValues: filters.map { ($0.key.rawValue, $0.value) }))
        let cards = old.filter { $0.status == .liked || $0.isMain } + Discover.buildDeck(seed: seed, filters: filters)
        saveCards(cards)
        saveMeta(meta)
        return (meta, cards)
    }

    /// Deals the next 11 faces of this deck (Discover never runs out).
    func dealMore(_ cards: [Card]) -> [Card] {
        guard let meta = loadMeta() else { return [] }
        let prefix = String(meta.seed, radix: 36) + "-"
        let from = (cards.compactMap { $0.id.hasPrefix(prefix) ? Int($0.id.dropFirst(prefix.count)) : nil }.max() ?? 0) + 1
        let filters = Dictionary(uniqueKeysWithValues: meta.filters.compactMap { k, v in PersonaKey(rawValue: k).map { ($0, v) } })
        return Discover.buildDeck(seed: meta.seed, filters: filters, from: from, taken: cards.map(\.persona.name))
    }

    /// Forgets all but the last few women you passed on, so an endless deck doesn't fill the phone.
    func prunePassed(_ cards: [Card], keep: Int = 10) -> Set<String> {
        let old = cards.filter { $0.status == .passed && !$0.isMain }
            .sorted { ($0.decidedAt ?? 0) > ($1.decidedAt ?? 0) }
            .dropFirst(keep)
        for c in old {
            for k in ["portrait", "hello"] + Discover.photoKinds { try? FileManager.default.removeItem(at: file(c.id, k)) }
        }
        return Set(old.map(\.id))
    }
}

/// omegle-mobile's /discover: the free portrait + blurb, profile photos and hello voice note.
struct DiscoverAPI {
    let api: API
    let walletId: String?

    private func firstEvent(_ body: [String: Any]) async throws -> JSONValue {
        var b = body
        b["walletId"] = orNull(walletId)
        for try await e in try await api.events("discover", b) {
            if e["type"]?.string == "error" { throw DiscoverError(message: e["message"]?.string ?? "Something went wrong.") }
            return e
        }
        throw DiscoverError(message: "The connection dropped. Try again.")
    }

    func card(_ persona: Persona) async throws -> (portrait: Data, sig: String, blurb: String) {
        let e = try await firstEvent(["action": "card", "persona": jsonObject(persona)])
        guard let b64 = e["portrait"]?.string, let data = Data(base64Encoded: b64), let sig = e["sig"]?.string else {
            throw DiscoverError(message: "She's camera-shy right now. Try again in a moment.")
        }
        return (data, sig, e["blurb"]?.string ?? "")
    }

    func photo(_ persona: Persona, kind: String, portrait: Data?, sig: String?, references: [String]) async throws -> Data {
        var body: [String: Any] = ["action": "photo", "persona": jsonObject(persona), "kind": kind]
        if let portrait, let sig {
            body["portrait"] = portrait.base64EncodedString()
            body["sig"] = sig
        } else {
            body["references"] = references
        }
        let e = try await firstEvent(body)
        guard let b64 = e["image"]?.string, let data = Data(base64Encoded: b64) else {
            throw DiscoverError(message: "Her photo didn't come out. Try again.")
        }
        return data
    }

    func hello(_ persona: Persona, voice: String?) async throws -> (audio: Data, transcript: String) {
        let res = try await api.post("discover", ["action": "hello", "persona": jsonObject(persona), "voice": orNull(voice), "walletId": orNull(walletId)])
        guard (200..<300).contains(res.status), let b64 = res.body["base64"]?.string, let data = Data(base64Encoded: b64) else {
            throw DiscoverError(message: res.body["error"]?.string ?? "Her voice note won't play right now.")
        }
        return (data, res.body["transcript"]?.string ?? "")
    }
}

struct DiscoverError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}
