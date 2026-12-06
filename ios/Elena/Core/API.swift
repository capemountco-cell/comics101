import Foundation

/// Where the app's server lives: the omegle-mobile Supabase Edge Function in the "fillsign"
/// project. It runs the same handlers as the web's /api/* and holds every secret; the phone
/// holds none.
enum Config {
    static let functionURL = URL(
        string: "https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/omegle-mobile")!
    /// Stripe sends buyers back here after checkout (`/?paid=cs_…`); the app catches it.
    static let webOrigin = "https://omegle.omniiii.com"
}

/// A non-2xx answer, with the server's JSON body.
struct HTTPFailure: LocalizedError {
    let status: Int
    let body: JSONValue

    var errorDescription: String? { body["error"]?.string ?? "Request failed (\(status))" }
    var needCoins: (cost: Int?, balance: Int?)? {
        guard status == 402, body["error"]?.string == "need_coins" else { return nil }
        return (body["cost"]?.int, body["balance"]?.int)
    }
}

/// Talks to omegle-mobile: JSON posts and server-sent-event streams (`data: {json}` lines).
struct API {
    var base = Config.functionURL
    var session: URLSession = .shared

    func request(_ name: String, _ body: [String: Any], timeout: TimeInterval = 120) throws -> URLRequest {
        var req = URLRequest(url: base.appendingPathComponent(name), timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.setValue(DeviceID.current(), forHTTPHeaderField: "x-omegle-device")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        return req
    }

    /// A JSON post. Returns the status and body (non-2xx is returned, not thrown).
    func post(_ name: String, _ body: [String: Any]) async throws -> (status: Int, body: JSONValue) {
        let (data, response) = try await session.data(for: request(name, body))
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONDecoder().decode(JSONValue.self, from: data)) ?? .object([:])
        return (status, json)
    }

    /// Opens a stream. Throws `HTTPFailure` for a non-2xx answer; otherwise yields each event.
    func events(_ name: String, _ body: [String: Any]) async throws -> AsyncThrowingStream<JSONValue, Error> {
        let (bytes, response) = try await session.bytes(for: request(name, body))
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            var data = Data()
            for try await b in bytes { data.append(b) }
            throw HTTPFailure(status: status, body: (try? JSONDecoder().decode(JSONValue.self, from: data)) ?? .object([:]))
        }
        return AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    for try await line in bytes.lines {
                        if let event = SSE.parse(line) { continuation.yield(event) }
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }
}

enum SSE {
    /// One `data: {json}` line to an event; comments (": keep-alive") and blanks give nil.
    static func parse(_ line: String) -> JSONValue? {
        guard line.hasPrefix("data:") else { return nil }
        let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
        guard let data = payload.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(JSONValue.self, from: data)
    }

    /// Splits a whole SSE body into events (used by tests and buffered reads).
    static func parseAll(_ text: String) -> [JSONValue] {
        text.components(separatedBy: "\n\n").compactMap { block in
            let data = block.split(separator: "\n").filter { $0.hasPrefix("data:") }
                .map { $0.dropFirst(5).trimmingCharacters(in: .whitespaces) }.joined(separator: "\n")
            return data.isEmpty ? nil : parse("data: " + data)
        }
    }
}

/// Encodable → a JSONSerialization object, for building request bodies.
func jsonObject<T: Encodable>(_ value: T) -> Any {
    guard let data = try? JSONEncoder().encode(value),
        let obj = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
    else { return NSNull() }
    return obj
}

/// A random id for this install, sent so the server can rate-limit per device. Not tied to the user.
enum DeviceID {
    static func current(_ defaults: UserDefaults = .standard) -> String {
        if let id = defaults.string(forKey: "deviceID"), !id.isEmpty { return id }
        let id = UUID().uuidString
        defaults.set(id, forKey: "deviceID")
        return id
    }
}

/// True for errors that mean the connection dropped (TypeError / "failed to fetch" on the web).
func isNetworkError(_ error: Error) -> Bool {
    if error is URLError { return true }
    let ns = error as NSError
    return ns.domain == NSURLErrorDomain
}
