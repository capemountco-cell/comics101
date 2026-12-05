import Foundation

/// Where the app's server lives: the omegle-mobile Supabase Edge Function in the "fillsign"
/// project. It holds the OpenAI key; the phone never sees it.
enum Config {
    static let functionURL = URL(
        string: "https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/omegle-mobile")!
    /// The project's public (publishable) key. Not a secret: it only identifies the project.
    static let publishableKey = ""
}

/// The photo she decided to send, as the server describes it.
struct PhotoRequest: Codable, Equatable {
    var scene: String
    var outfit: String
    var pose: String
    var framing: String
    var mood: String
}

struct ChatReply: Decodable, Equatable {
    let text: String
    let photo: PhotoRequest?
}

enum PhotoOutcome: Equatable {
    case photo(Data, caption: String, note: String?)
    /// She couldn't send it; `text` is her line about it.
    case failed(text: String)
}

struct ChatInput: Equatable {
    var message: String
    var history: [Turn]
    var userName: String?
    var memories: [String]
    var timeZone: String = TimeZone.current.identifier
}

protocol ElenaService {
    func chat(_ input: ChatInput) async throws -> ChatReply
    func photo(_ request: PhotoRequest, history: [Turn]) async throws -> PhotoOutcome
}

enum APIError: LocalizedError, Equatable {
    case server(status: Int, message: String)
    case badResponse

    var errorDescription: String? {
        switch self {
        case .server(_, let message): return message
        case .badResponse: return "She can't reply right now. Try again in a minute."
        }
    }
}

final class ElenaAPI: ElenaService {
    private let url: URL
    private let key: String
    private let deviceID: String
    private let session: URLSession

    init(
        url: URL = Config.functionURL,
        key: String = Config.publishableKey,
        deviceID: String = DeviceID.current(),
        session: URLSession = .shared
    ) {
        self.url = url
        self.key = key
        self.deviceID = deviceID
        self.session = session
    }

    func chat(_ input: ChatInput) async throws -> ChatReply {
        var body: [String: Any] = [
            "action": "chat",
            "message": input.message,
            "history": input.history.map { ["role": $0.role, "content": $0.content] },
            "memories": input.memories,
            "timeZone": input.timeZone,
        ]
        if let name = input.userName { body["userName"] = name }
        let data = try await post(body, timeout: 60)
        return try ElenaAPI.decodeChat(data)
    }

    func photo(_ request: PhotoRequest, history: [Turn]) async throws -> PhotoOutcome {
        let body: [String: Any] = [
            "action": "photo",
            "request": [
                "scene": request.scene, "outfit": request.outfit, "pose": request.pose,
                "framing": request.framing, "mood": request.mood,
            ],
            "history": history.map { ["role": $0.role, "content": $0.content] },
        ]
        let data = try await post(body, timeout: 150)
        return try ElenaAPI.decodePhoto(data)
    }

    private func post(_ body: [String: Any], timeout: TimeInterval) async throws -> Data {
        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(deviceID, forHTTPHeaderField: "x-omegle-device")
        if !key.isEmpty {
            req.setValue(key, forHTTPHeaderField: "apikey")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse else { throw APIError.badResponse }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError.server(status: http.statusCode, message: ElenaAPI.errorMessage(data))
        }
        return data
    }

    // MARK: Decoding (static so it can be unit-tested)

    static func decodeChat(_ data: Data) throws -> ChatReply {
        guard let reply = try? JSONDecoder().decode(ChatReply.self, from: data) else {
            throw APIError.badResponse
        }
        return reply
    }

    static func decodePhoto(_ data: Data) throws -> PhotoOutcome {
        struct Raw: Decodable {
            let base64: String?
            let caption: String?
            let note: String?
            let failed: Bool?
            let text: String?
        }
        guard let raw = try? JSONDecoder().decode(Raw.self, from: data) else {
            throw APIError.badResponse
        }
        if raw.failed == true {
            return .failed(text: raw.text ?? "ugh, it didn't send. ask me again?")
        }
        guard let b64 = raw.base64, let bytes = Data(base64Encoded: b64), !bytes.isEmpty else {
            throw APIError.badResponse
        }
        return .photo(bytes, caption: raw.caption ?? "[photo]", note: raw.note)
    }

    static func errorMessage(_ data: Data) -> String {
        struct Err: Decodable { let error: String? }
        if let message = (try? JSONDecoder().decode(Err.self, from: data))?.error, !message.isEmpty {
            return message
        }
        return APIError.badResponse.errorDescription!
    }
}

/// A random id for this install, sent so the server can rate-limit per device. Not tied to the user.
enum DeviceID {
    static let key = "deviceID"

    static func current(_ defaults: UserDefaults = .standard) -> String {
        if let id = defaults.string(forKey: key), !id.isEmpty { return id }
        let id = UUID().uuidString
        defaults.set(id, forKey: key)
        return id
    }
}
