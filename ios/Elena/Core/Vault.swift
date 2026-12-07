import CryptoKit
import Foundation

enum VaultError: LocalizedError {
    case crypto
    /// The chat is on the device but its key is gone.
    case unreadable
    case badBackup

    var errorDescription: String? {
        switch self {
        case .crypto, .unreadable: return "Your saved chat couldn't be opened"
        case .badBackup: return "That isn't an Elena backup file."
        }
    }
}

/// A photo or audio clip she sent (images and mp3s share this store, like the web).
struct MediaRecord: Codable, Equatable, Identifiable {
    var id: String
    var mime: String
    var caption: String
    var createdAt: Double
}

/// Everything in one chat except the media bytes. Sealed as one file.
struct VaultContents: Codable, Equatable {
    var messages: [StoredMessage] = []
    var memories: [StoredMemory] = []
    var media: [MediaRecord] = []
    var name: String?
    var summary: String = ""
    var customization: Customization?
    var contactPhoto: String?
    var voicemails = VoicemailState()
    var pendingPhoto: PendingPhoto?
    var createdAt: Double = Clock.ms()
}

/// One encrypted chat on disk: Application Support/vaults/<id>/ with contents.bin (sealed JSON)
/// and media/<id>.bin (sealed bytes). The main chat ("device") uses a random key kept in the
/// Keychain; each pattern chat's key comes from its pattern.
final class Vault {
    let id: String
    private let key: SymmetricKey
    let root: URL
    private(set) var contents: VaultContents

    static var baseURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("vaults", isDirectory: true)
    }

    var isPattern: Bool { id != "device" && !isMatch }
    /// A Discover match's chat (opened with the device key).
    var isMatch: Bool { id.hasPrefix(Vault.matchPrefix) }
    var matchId: String? { isMatch ? String(id.dropFirst(Vault.matchPrefix.count)) : nil }
    private var contentsURL: URL { root.appendingPathComponent("contents.bin") }
    private var mediaDir: URL { root.appendingPathComponent("media", isDirectory: true) }

    init(id: String, key: SymmetricKey, base: URL = Vault.baseURL) throws {
        self.id = id
        self.key = key
        root = base.appendingPathComponent(id, isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try? (root as NSURL).setResourceValue(true, forKey: .isExcludedFromBackupKey)
        let url = root.appendingPathComponent("contents.bin")
        if let data = try? Data(contentsOf: url) {
            guard let plain = try? Seal.open(data, key: key),
                let decoded = try? JSONDecoder().decode(VaultContents.self, from: plain)
            else { throw VaultError.unreadable }
            contents = decoded
        } else {
            contents = VaultContents()
        }
    }

    // MARK: Opening

    static let deviceKeyAccount = "elena.deviceKey"

    /// The main chat. Throws `unreadable` if a chat exists but its key is gone.
    static func openDevice(base: URL = Vault.baseURL) throws -> Vault {
        try Vault(id: "device", key: deviceKey(base: base), base: base)
    }

    /// The device key (Keychain), made on first use. Throws `unreadable` if a chat exists but its
    /// key is gone.
    static func deviceKey(base: URL = Vault.baseURL) throws -> SymmetricKey {
        if let raw = Keychain.get(deviceKeyAccount) { return SymmetricKey(data: raw) }
        let exists = FileManager.default.fileExists(
            atPath: base.appendingPathComponent("device/contents.bin").path)
        if exists { throw VaultError.unreadable }
        let raw = Seal.randomBytes(32)
        Keychain.set(raw, for: deviceKeyAccount)
        return SymmetricKey(data: raw)
    }

    // MARK: Discover matches

    static let matchPrefix = "match-"

    private static func matchVaultId(_ id: String) -> String {
        matchPrefix + String(id.filter { $0.isLetter || $0.isNumber || $0 == "-" }.prefix(60))
    }

    /// A match's own chat, made the first time.
    static func openMatch(_ id: String, base: URL = Vault.baseURL) throws -> Vault {
        try Vault(id: matchVaultId(id), key: deviceKey(base: base), base: base)
    }

    /// Reads a match's chat without opening it in the app.
    static func peekMatch(_ id: String, base: URL = Vault.baseURL) -> VaultContents? {
        let url = base.appendingPathComponent(matchVaultId(id)).appendingPathComponent("contents.bin")
        guard FileManager.default.fileExists(atPath: url.path), let v = try? openMatch(id, base: base) else { return nil }
        return v.contents
    }

    /// Deletes the main chat and its key (after "Start a new chat" on an unreadable chat).
    static func resetDevice(base: URL = Vault.baseURL) {
        try? FileManager.default.removeItem(at: base.appendingPathComponent("device"))
        Keychain.delete(deviceKeyAccount)
    }

    // MARK: Pattern vaults

    static var knownVaults: [String] {
        get { UserDefaults.standard.stringArray(forKey: "elena.vaults") ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: "elena.vaults") }
    }

    static var salt: Data {
        if let s = UserDefaults.standard.data(forKey: "elena.salt"), s.count == 16 { return s }
        let s = Seal.randomBytes(16)
        UserDefaults.standard.set(s, forKey: "elena.salt")
        return s
    }

    static func derive(_ pattern: [Int]) -> (key: SymmetricKey, id: String) {
        PatternKey.derive(pattern, salt: salt)
    }

    static func openPattern(id: String, key: SymmetricKey, create: Bool, base: URL = Vault.baseURL) throws -> Vault {
        let v = try Vault(id: id, key: key, base: base)
        if create && !knownVaults.contains(id) {
            knownVaults.append(id)
            try v.save()
        }
        return v
    }

    // MARK: Saving

    func save() throws {
        let data = try JSONEncoder().encode(contents)
        try Seal.seal(data, key: key).write(to: contentsURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    func update(_ change: (inout VaultContents) -> Void) {
        change(&contents)
        try? save()
    }

    // MARK: Media

    @discardableResult
    func addMedia(_ bytes: Data, mime: String, caption: String, id: String = UUID().uuidString.lowercased()) throws -> MediaRecord {
        try FileManager.default.createDirectory(at: mediaDir, withIntermediateDirectories: true)
        try Seal.seal(bytes, key: key).write(to: mediaDir.appendingPathComponent("\(id).bin"), options: .atomic)
        let record = MediaRecord(id: id, mime: mime, caption: caption, createdAt: Clock.ms())
        update { $0.media.append(record) }
        return record
    }

    /// Puts new bytes under an existing media id (a locked photo's preview → the real photo).
    func replaceMedia(_ id: String, bytes: Data, mime: String) throws {
        try FileManager.default.createDirectory(at: mediaDir, withIntermediateDirectories: true)
        try Seal.seal(bytes, key: key).write(to: mediaDir.appendingPathComponent("\(id).bin"), options: .atomic)
        update { c in
            if let i = c.media.firstIndex(where: { $0.id == id }) { c.media[i].mime = mime }
        }
    }

    func removeMedia(_ id: String) {
        try? FileManager.default.removeItem(at: mediaDir.appendingPathComponent("\(id).bin"))
        update { $0.media.removeAll { $0.id == id } }
    }

    func media(_ id: String) -> Data? {
        guard let data = try? Data(contentsOf: mediaDir.appendingPathComponent("\(id).bin")) else { return nil }
        return try? Seal.open(data, key: key)
    }

    // MARK: Erase

    /// Removes everything in this chat. A pattern chat is forgotten too.
    func erase() {
        try? FileManager.default.removeItem(at: root)
        contents = VaultContents()
        if isPattern { Vault.knownVaults.removeAll { $0 == id } }
    }

    // MARK: Backup (same JSON as the web: {app:"elena", version:2, ...})

    struct Backup: Codable {
        struct Photo: Codable {
            var id: String
            var caption: String
            var createdAt: Double
            var dataUrl: String
        }
        var app: String
        var version: Int
        var name: String?
        var summary: String
        var messages: [StoredMessage]
        var memories: [StoredMemory]
        var photos: [Photo]
    }

    func exportBackup() throws -> Data {
        let photos = contents.media.compactMap { m -> Backup.Photo? in
            guard let bytes = media(m.id) else { return nil }
            return .init(id: m.id, caption: m.caption, createdAt: m.createdAt,
                         dataUrl: "data:\(m.mime);base64,\(bytes.base64EncodedString())")
        }
        let b = Backup(app: "elena", version: 2, name: contents.name, summary: contents.summary,
                       messages: contents.messages, memories: contents.memories, photos: photos)
        let enc = JSONEncoder()
        enc.outputFormatting = [.withoutEscapingSlashes]
        return try enc.encode(b)
    }

    func importBackup(_ data: Data) throws {
        guard let b = try? JSONDecoder().decode(Backup.self, from: data), b.app == "elena", b.version == 2 else {
            throw VaultError.badBackup
        }
        try? FileManager.default.removeItem(at: mediaDir)
        let keep = (contents.customization, contents.contactPhoto)
        contents = VaultContents()
        contents.customization = keep.0
        contents.name = b.name
        contents.summary = b.summary
        contents.messages = b.messages
        contents.memories = b.memories
        try save()
        for p in b.photos {
            guard let comma = p.dataUrl.firstIndex(of: ","),
                let bytes = Data(base64Encoded: String(p.dataUrl[p.dataUrl.index(after: comma)...]))
            else { continue }
            let header = p.dataUrl[..<comma]
            let mime = header.dropFirst(5).split(separator: ";").first.map(String.init) ?? "image/jpeg"
            var rec = try addMedia(bytes, mime: mime, caption: p.caption, id: p.id)
            rec.createdAt = p.createdAt
            update { c in
                if let i = c.media.firstIndex(where: { $0.id == p.id }) { c.media[i] = rec }
            }
        }
    }
}
