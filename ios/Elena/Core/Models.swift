import Foundation

/// Any JSON value, for passing server objects through unchanged (e.g. her photo request).
enum JSONValue: Codable, Equatable, Hashable {
    case string(String), number(Double), bool(Bool), object([String: JSONValue]),
        array([JSONValue]), null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let a = try? c.decode([JSONValue].self) { self = .array(a) }
        else { self = .object(try c.decode([String: JSONValue].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let s): try c.encode(s)
        case .number(let n): try c.encode(n)
        case .bool(let b): try c.encode(b)
        case .object(let o): try c.encode(o)
        case .array(let a): try c.encode(a)
        case .null: try c.encodeNil()
        }
    }

    subscript(key: String) -> JSONValue? {
        if case .object(let o) = self { return o[key] }
        return nil
    }

    var string: String? { if case .string(let s) = self { return s } else { return nil } }
    var number: Double? { if case .number(let n) = self { return n } else { return nil } }
    var int: Int? { number.map { Int($0) } }
    var array: [JSONValue]? { if case .array(let a) = self { return a } else { return nil } }
}

enum Role: String, Codable { case user, assistant }

struct Turn: Codable, Equatable, Hashable {
    var role: Role
    var content: String
}

/// One chat message, as the web stores it (StoredMessage).
struct StoredMessage: Codable, Equatable, Identifiable, Hashable {
    var id: String
    var role: Role
    var content: String
    var photoId: String?
    var audioId: String?
    /// Milliseconds since 1970, like the web (the opener is 0).
    var createdAt: Double
    var summarized: Bool?
    /// A photo made but not paid for: photoId is its blurred preview, the real photo is locked.
    var locked: LockedPhoto?

    var date: Date { Date(timeIntervalSince1970: createdAt / 1000) }
    var isVisible: Bool { photoId != nil || audioId != nil || !content.isEmpty }
}

/// A photo the server made but sent locked: the real photo, encrypted with a key only the server
/// holds, opened by paying `cost` coins at photo-unlock. The app keeps the encrypted photo as a
/// media file (`tokenId`); a web backup carries it inline (`token`, base64).
struct LockedPhoto: Codable, Equatable, Hashable {
    var tokenId: String?
    var token: String?
    var cost: Int
}

/// Something she remembers (StoredMemory).
struct StoredMemory: Codable, Equatable, Identifiable, Hashable {
    var content: String
    var kind: String
    var importance: Int
    var about: String?
    var id: String
    var createdAt: Double
}

/// A memory as the server sends it.
struct MemoryItem: Codable, Equatable {
    var content: String
    var kind: String
    var importance: Int
    var about: String?
}

/// A photo she promised and the context to make it (meta "pendingPhoto").
struct PendingPhoto: Codable, Equatable {
    var request: JSONValue
    var history: [Turn]
    var startedAt: Double
}

struct Voicemail: Codable, Equatable, Identifiable {
    var id: String
    var at: Double
    var seconds: Int
    var audioId: String?
    var transcript: String?
    var heard: Bool?
}

struct VoicemailState: Codable, Equatable {
    var firstCallAt: Double?
    var nextAt: Double?
    var items: [Voicemail] = []
    var bonus: Bool?
}

enum Clock {
    static func ms(_ date: Date = Date()) -> Double { (date.timeIntervalSince1970 * 1000).rounded() }
}
