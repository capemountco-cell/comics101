import Foundation

/// Her customizable look and personality ("Customize her"), mirroring src/lib/persona.ts. Every
/// option is a fixed choice, validated again on the server.
struct PersonaOption: Identifiable, Hashable {
    let id: String
    let label: String
    let prompt: String
}

enum PersonaKey: String, CaseIterable, Codable, Hashable {
    case age, ethnicity, eyes, hairStyle, hairColor, body, bust, butt, personality, tattoos,
        relationship

    var label: String {
        switch self {
        case .age: return "Age"
        case .ethnicity: return "Ethnicity"
        case .eyes: return "Eye colour"
        case .hairStyle: return "Hair style"
        case .hairColor: return "Hair colour"
        case .body: return "Body type"
        case .bust: return "Bust"
        case .butt: return "Butt"
        case .tattoos: return "Tattoos"
        case .personality: return "Personality"
        case .relationship: return "Relationship"
        }
    }

    var options: [PersonaOption] { PersonaCatalog.options[self] ?? [] }

    /// The keys that change how she looks (a new look is generated when any of these change).
    static let lookKeys: [PersonaKey] = [
        .age, .ethnicity, .eyes, .hairStyle, .hairColor, .body, .bust, .butt, .tattoos,
    ]
}

enum PersonaCatalog {
    private static func o(_ id: String, _ label: String, _ prompt: String? = nil) -> PersonaOption {
        PersonaOption(id: id, label: label, prompt: prompt ?? label.lowercased())
    }

    static let options: [PersonaKey: [PersonaOption]] = [
        .age: [
            // Ids kept from the old bands so saved profiles load; labels and ages are the web's.
            o("21-25", "20–24", "20–24"), o("26-30", "25–29", "25–29"),
            o("31-35", "30–34", "30–34"), o("36-45", "35–42", "35–42"),
        ],
        .ethnicity: [
            o("nordic", "Scandinavian", "Scandinavian-looking"), o("european", "European", "European"),
            o("latina", "Latina", "Latina"), o("black", "Black", "Black"),
            o("east-asian", "East Asian", "East Asian"), o("south-asian", "South Asian", "South Asian"),
            o("middle-eastern", "Middle Eastern", "Middle Eastern"), o("mixed", "Mixed", "mixed-race"),
        ],
        .eyes: [
            o("blue-grey", "Blue-grey", "striking blue-grey eyes"), o("blue", "Blue", "bright blue eyes"),
            o("green", "Green", "green eyes"), o("hazel", "Hazel", "warm hazel eyes"),
            o("brown", "Brown", "brown eyes"), o("dark-brown", "Dark brown", "deep dark brown eyes"),
        ],
        .hairStyle: [
            o("ponytail", "Slicked ponytail",
              "usually slicked straight back into a low wavy ponytail or a messy bun"),
            o("long-straight", "Long straight", "long, straight and sleek"),
            o("long-wavy", "Long wavy", "long, loose and wavy"),
            o("curly", "Curly", "big natural curls"),
            o("bob", "Bob", "a chic chin-length bob"),
            o("braids", "Braids", "long braids"),
        ],
        .hairColor: [
            o("honey-blonde", "Honey blonde", "honey-blonde hair with slightly darker roots"),
            o("platinum", "Platinum", "platinum blonde hair"),
            o("brunette", "Brunette", "rich brunette hair"),
            o("black", "Black", "glossy black hair"),
            o("auburn", "Auburn", "auburn red hair"),
            o("copper", "Copper", "bright copper hair"),
            o("balayage", "Brunette balayage",
              "brunette hair with sun-kissed honey balayage highlights"),
        ],
        .body: [
            o("hourglass", "Curvy hourglass", "curvy hourglass figure"),
            o("voluptuous", "Voluptuous", "voluptuous, full-figured body"),
            o("athletic", "Athletic", "toned, athletic body"),
            o("slim", "Slim", "slim, slender figure"),
            o("thick", "Thick", "thick, curvy body with full hips and thighs"),
        ],
        .bust: [
            o("medium", "Medium", "a natural medium bust"),
            o("large", "Large", "a large, full bust"),
            o("very-large", "Very large", "a very full, large bust (always clearly busty)"),
            o("huge", "Huge", "a huge, very full bust (always very busty)"),
        ],
        .butt: [
            o("small", "Small", "a small, perky butt"),
            o("round", "Round", "a round, shapely butt"),
            o("athletic", "Athletic", "a firm, athletic butt"),
            o("large", "Large", "a large, curvy butt"),
        ],
        .personality: [
            o("flirty", "Flirty & playful", "warm, teasing and quick-witted; flirts with confidence"),
            o("sweet", "Sweet & caring",
              "sweet, affectionate and caring; flirts softly and makes them feel special"),
            o("bold", "Confident & bold",
              "confident, bold and direct; takes the lead and says exactly what she wants"),
            o("shy", "Shy but curious",
              "a little shy at first but curious and quietly flirty, opening up as they talk"),
            o("witty", "Witty & sarcastic",
              "witty, sarcastic and playful; teases a lot and loves banter"),
        ],
        .tattoos: [
            o("none", "None", "no tattoos anywhere on her skin"),
            o("small", "Small & delicate", "a few small, delicate fine-line tattoos"),
            o("several", "Several",
              "several tattoos: a sleeve on one forearm and a script tattoo on her chest"),
        ],
        .relationship: [
            o("crush", "New crush", "someone you're getting close to and have a crush on"),
            o("girlfriend", "Girlfriend",
              "their girlfriend, already together and comfortable with each other"),
            o("stranger", "Stranger",
              "someone you just met online, intrigued and getting to know them"),
            o("best-friend", "Best friend", "their best friend, with an obvious spark between you"),
        ],
    ]

    static let skin: [String: String] = [
        "nordic": "fair Nordic skin with a few freckles and rosy cheeks, Scandinavian facial features",
        "european":
            "sun-kissed olive European skin with light freckles and rosy cheeks, Southern European facial features",
        "latina": "warm golden-tan Latina skin, Latin American facial features",
        "black": "deep brown skin, Black African facial features",
        "east-asian":
            "light golden East Asian skin, East Asian facial features with monolid or soft double-lid eyes",
        "south-asian": "warm brown South Asian skin, South Asian facial features",
        "middle-eastern": "olive-tan Middle Eastern skin, Middle Eastern facial features",
        "mixed": "light-brown skin from a Black and white mixed heritage, mixed-race facial features",
    ]

    static let hairSwatch: [String: UInt32] = [
        "honey-blonde": 0xD9B26F, "platinum": 0xECE3CF, "brunette": 0x5B3A22, "black": 0x151110,
        "auburn": 0x8C3A1F, "copper": 0xC4622D, "balayage": 0x8A6240,
    ]
    static let eyeSwatch: [String: UInt32] = [
        "blue-grey": 0x7D93A3, "blue": 0x3D7FD0, "green": 0x4F8A55, "hazel": 0x8A6A35,
        "brown": 0x6A4224, "dark-brown": 0x3A2416,
    ]
}

/// Her persona: a name plus one option id per key. Encodes to the same JSON as the web.
struct Persona: Codable, Equatable, Hashable {
    var name: String
    var values: [PersonaKey: String]

    static let `default` = Persona(
        name: "Elena",
        values: [
            .age: "26-30", .ethnicity: "european", .eyes: "hazel", .hairStyle: "long-wavy",
            .hairColor: "balayage", .tattoos: "none", .body: "hourglass", .bust: "very-large",
            .butt: "round", .personality: "flirty", .relationship: "crush",
        ])

    subscript(key: PersonaKey) -> String {
        get { values[key] ?? Persona.default.values[key]! }
        set { values[key] = newValue }
    }

    func pick(_ key: PersonaKey) -> PersonaOption {
        let opts = key.options
        return opts.first { $0.id == self[key] }
            ?? opts.first { $0.id == Persona.default[key] }!
    }

    /// Each age band's youngest and oldest age (the web's AGE_RANGES).
    static let ageRanges: [String: (Int, Int)] = [
        "21-25": (20, 24), "26-30": (25, 29), "31-35": (30, 34), "36-45": (35, 42),
    ]

    /// Her exact age, as the web's personaAge: in her band, from the sum of her name's UTF-16
    /// code units. Elena as shipped stays 27.
    var age: Int {
        if self == Persona.default { return 27 }
        let (lo, hi) = Persona.ageRanges[pick(.age).id] ?? (25, 29)
        let sum = name.utf16.reduce(0) { $0 + Int($1) }
        return lo + sum % (hi - lo + 1)
    }

    /// Her look in words (personaAppearance), used for calls.
    var appearance: String {
        [
            "\(age)-year-old \(pick(.ethnicity).prompt) woman",
            "\(pick(.hairColor).prompt), \(pick(.hairStyle).prompt)",
            pick(.eyes).prompt,
            PersonaCatalog.skin[self[.ethnicity]] ?? PersonaCatalog.skin["nordic"]!,
            "full natural lips, softly defined brows",
            "\(pick(.body).prompt) with \(pick(.bust).prompt) and \(pick(.butt).prompt)",
            "minimal no-makeup look",
            pick(.tattoos).prompt,
            jewelry,
        ].joined(separator: ", ")
    }

    /// Her jewellery (personaJewelry): Elena's fish necklace for Elena only; everyone else gets
    /// one look picked from her name, or none at all. Same list and hash as the web app.
    var jewelry: String {
        let key = name.trimmingCharacters(in: .whitespaces).lowercased()
        if key == "elena" {
            return "always wears chunky gold teardrop hoop earrings and a thin gold rope chain with a small gold fish pendant"
        }
        var h: UInt32 = 0x811c9dc5
        for unit in key.utf16 { h ^= UInt32(unit); h = h &* 0x01000193 }
        return Persona.jewelryLooks[Int(h % UInt32(Persona.jewelryLooks.count))]
    }

    static let jewelryLooks = [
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
    ]

    var personality: String { pick(.personality).prompt }

    // MARK: Codable as a flat object {name, age, ethnicity, ...}

    private struct Key: CodingKey {
        var stringValue: String
        init(_ s: String) { stringValue = s }
        init?(stringValue: String) { self.stringValue = stringValue }
        var intValue: Int? { nil }
        init?(intValue: Int) { nil }
    }

    init(name: String, values: [PersonaKey: String]) {
        self.name = name
        self.values = values
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        name = (try? c.decode(String.self, forKey: Key("name"))) ?? "Elena"
        var v: [PersonaKey: String] = [:]
        for k in PersonaKey.allCases {
            if let s = try? c.decode(String.self, forKey: Key(k.rawValue)),
                k.options.contains(where: { $0.id == s })
            {
                v[k] = s
            } else {
                v[k] = Persona.default.values[k]
            }
        }
        values = v
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(name, forKey: Key("name"))
        for k in PersonaKey.allCases { try c.encode(self[k], forKey: Key(k.rawValue)) }
    }

    /// The name as the server keeps it: letters, marks, apostrophes, spaces and hyphens, ≤20.
    static func cleanName(_ raw: String) -> String {
        let kept = raw.unicodeScalars.filter {
            CharacterSet.letters.contains($0) || CharacterSet.nonBaseCharacters.contains($0)
                || $0 == "'" || $0 == " " || $0 == "-"
        }
        let s = String(String.UnicodeScalarView(kept)).trimmingCharacters(in: .whitespaces)
        return String(s.prefix(20))
    }
}

/// Saved customization: persona plus up to 3 reference portraits (base64 JPEG, no data: prefix).
struct Customization: Codable, Equatable {
    var persona: Persona
    var portraits: [String]
    /// Her ElevenLabs voice (a Discover match's own); her default voice when nil.
    var voice: String? = nil
}

enum Closeness: String, CaseIterable, Codable {
    case subtle, balanced, full

    var label: String {
        switch self {
        case .subtle: return "Subtle"
        case .balanced: return "Balanced"
        case .full: return "Full change"
        }
    }

    var hint: String {
        switch self {
        case .subtle: return "Keeps her face. Only what you change, gently."
        case .balanced: return "Clearly your changes, still shaped by her photos."
        case .full: return "A new woman built from your choices."
        }
    }
}
