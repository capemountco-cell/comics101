import Foundation
import UIKit

/// Her voices (ElevenLabs), mirroring src/lib/voices.ts. Elena keeps Hope; each of the other 11
/// women in Discover gets one by her place in the deck and keeps it once you match.
enum Voices {
    static let defaultId = "WAhoMTNdLdMoq1j3wf3I"
    static let all: [(id: String, name: String)] = [
        (defaultId, "Hope"),
        ("DFsSziEcElk6CchtHxRP", "Olivia"),
        ("ufIE5LzEQaxC6o6nZyLw", "Veda Sky"),
        ("k3aBLZ4CYlclaAsNbEhg", "Lucy"),
        ("J0KADMibqki6Kui5EyUc", "Elaris"),
        ("GKlIQpeVNfxqaJenySVM", "Malu"),
        ("0yXycMpRwL4LTPiuVlTR", "Claudia"),
        ("uO2qImlncuC6UpLz8UZU", "Chanel"),
        ("cgSgspJ2msm6clMCkdW9", "Jessica"),
        ("Bu3JFEroXe3V5IJVBj3d", "Violet"),
        ("Mq1xODcoHXXzYXUO0ImV", "Kaylee"),
        ("MYaUHY9dHqSH3OMyhKwN", "Julie"),
    ]
    static func name(_ id: String?) -> String { all.first { $0.id == id }?.name ?? "Hope" }
}

/// Discover, mirroring src/lib/discover.ts: card 1 is the main chat's woman; cards 2-12 are random
/// mixes of the "Customize her" options, each with her own name and voice.
enum Discover {
    static let deckSize = 12
    static let filterKeys: [PersonaKey] = [.age, .ethnicity, .hairColor, .body, .personality]
    static let photoKinds = ["bikini", "lingerie", "casual"]
    static let photoLabels = [
        "bikini": "Bikini · outdoors", "lingerie": "Lingerie · indoors", "casual": "Casual · outdoors",
    ]

    static let names: [String: [String]] = [
        "nordic": ["Freya", "Astrid", "Ingrid", "Linnea", "Saga", "Elsa"],
        "european": ["Chloe", "Sienna", "Giulia", "Camille", "Nina", "Ruby", "Tessa", "Lena"],
        "latina": ["Sofia", "Valentina", "Camila", "Lucia", "Mariana", "Paola"],
        "black": ["Maya", "Imani", "Zuri", "Amara", "Nia", "Kayla"],
        "east-asian": ["Aiko", "Mei", "Yuna", "Hana", "Jia", "Sora"],
        "south-asian": ["Priya", "Anika", "Riya", "Meera", "Isha", "Tara"],
        "middle-eastern": ["Layla", "Yasmin", "Nour", "Leila", "Dalia", "Sahar"],
        "mixed": ["Jade", "Skye", "Aaliyah", "Kira", "Zoe", "Naomi"],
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

    static func randomPersona(_ r: inout Seeded, filters: [PersonaKey: String], taken: [String]) -> Persona {
        var values: [PersonaKey: String] = [:]
        for key in PersonaKey.allCases {
            let ids = key.options.map(\.id)
            if let fixed = filters[key], ids.contains(fixed) { values[key] = fixed } else { values[key] = r.pick(ids) }
        }
        values[.relationship] = "stranger"
        let pool = (names[values[.ethnicity]!] ?? names["european"]!).filter { !taken.contains($0) }
        return Persona(name: r.pick(pool.isEmpty ? names["european"]! : pool), values: values)
    }

    static func buildDeck(seed: UInt32, filters: [PersonaKey: String], defaultName: String = "") -> [Card] {
        var r = Seeded(seed)
        var taken = [defaultName]
        return (1..<deckSize).map { i in
            let p = randomPersona(&r, filters: filters, taken: taken)
            taken.append(p.name)
            return Card(id: "\(String(seed, radix: 36))-\(i)", order: i + 1, persona: p, voice: Voices.all[i % Voices.all.count].id)
        }
    }

    static func tags(_ p: Persona) -> (String, String) { (p.pick(.ethnicity).label, p.pick(.personality).label) }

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
