import Foundation

/// One turn of the conversation as the server expects it.
struct Turn: Codable, Equatable {
    let role: String
    let content: String
}

/// The parts of a stored message the history needs (kept free of SwiftData so it is easy to test).
struct MessageSnapshot: Equatable {
    let role: String
    let text: String
    let kind: Message.Kind
    let caption: String?
}

enum Conversation {
    /// How many recent turns are sent with each message (the server keeps at most 40).
    static let historyLimit = 40

    static let opener =
        "hey you \u{1F642} finally. i was starting to think you'd forgotten about me. how's your day been?"

    /// The conversation so far as server turns: text as it is, photos as their caption
    /// ("[photo: …]") so she knows what she already sent, unfinished photos left out.
    static func turns(from messages: [MessageSnapshot], limit: Int = historyLimit) -> [Turn] {
        let turns: [Turn] = messages.compactMap { m in
            let role = m.role == "user" ? "user" : "assistant"
            switch m.kind {
            case .text:
                let text = m.text.trimmingCharacters(in: .whitespacesAndNewlines)
                return text.isEmpty ? nil : Turn(role: role, content: text)
            case .photo:
                guard let caption = m.caption, !caption.isEmpty else { return nil }
                return Turn(role: "assistant", content: caption)
            case .pendingPhoto, .failedPhoto:
                return nil
            }
        }
        return Array(turns.suffix(limit))
    }

    /// The readable part of a caption: "[photo: selfie, red dress, café]" -> "selfie, red dress, café".
    static func shortCaption(_ caption: String?) -> String {
        guard var c = caption?.trimmingCharacters(in: .whitespacesAndNewlines), !c.isEmpty else {
            return "photo"
        }
        if c.hasPrefix("[photo:") { c.removeFirst("[photo:".count) }
        if c.hasSuffix("]") { c.removeLast() }
        return c.trimmingCharacters(in: .whitespaces)
    }

    /// Quick replies under the chat, chosen by the time of day.
    static func greeting(at date: Date, calendar: Calendar = .current) -> String {
        switch calendar.component(.hour, from: date) {
        case 5..<12: return "good morning you"
        case 12..<18: return "how's your afternoon going?"
        default: return "can't sleep, talk to me?"
        }
    }

    static let photoAsk = "send me a pic of you right now?"

    /// A name typed in settings, tidied: trimmed, at most 40 characters, nil when empty.
    static func cleanName(_ raw: String) -> String? {
        let name = String(raw.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        return name.isEmpty ? nil : name
    }
}
