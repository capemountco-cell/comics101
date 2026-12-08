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

    static func randomPersona(_ r: inout Seeded, filters: [PersonaKey: String], taken: [String]) -> Persona {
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
        return Persona(name: r.pick(!fresh.isEmpty ? fresh : pool.isEmpty ? all : pool), values: values)
    }

    /// A batch of 11 new faces. The first (from 1) is cards 2-12; later batches continue the
    /// numbering, with recent names kept out (same numbers as the web app).
    static func buildDeck(seed: UInt32, filters: [PersonaKey: String], defaultName: String = "", from: Int = 1, taken recent: [String] = []) -> [Card] {
        var r = Seeded(from == 1 ? seed : seed ^ (UInt32(truncatingIfNeeded: from) &* 2_654_435_761))
        var taken = [defaultName] + recent.suffix(20)
        return (from..<(from + batchSize)).map { i in
            let p = randomPersona(&r, filters: filters, taken: taken)
            taken.append(p.name)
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

    /// The web's FNV-1a plus final mix (lib/persona-style hash), over UTF-16 like JavaScript.
    static func styleHash(_ s: String) -> UInt32 {
        var h: UInt32 = 0x811c9dc5
        for u in s.utf16 { h ^= UInt32(u); h = h &* 0x01000193 }
        h ^= h >> 16; h = h &* 0x85ebca6b
        h ^= h >> 13; h = h &* 0xc2b2ae35
        h ^= h >> 16
        return h
    }

    /// Her first message once you match.
    static func opener(_ p: Persona) -> String {
        switch p[.personality] {
        case "sweet": return "hiii, I'm \(p.name) 😊 you liked me and honestly it made my day. how's yours going?"
        case "bold": return "\(p.name) here. you swiped right, so I'm not going to play it cool: tell me something interesting about you 😉"
        case "shy": return "hi… I'm \(p.name) 🙈 I don't usually message first but you seemed nice. how are you?"
        case "witty": return "so you liked my profile. bold move 😌 I'm \(p.name). impress me with your best opening line"
        default: return "well hello you 😏 I'm \(p.name). I was hoping you'd swipe right… so what gave it away, my smile?"
        }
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
