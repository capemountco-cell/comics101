import Foundation
import SwiftData

/// One message in the chat, stored on the device with SwiftData.
@Model
final class Message {
    @Attribute(.unique) var id: UUID
    /// "user" or "assistant".
    var role: String
    var text: String
    /// See `Message.Kind`.
    var kind: String
    /// File name of the photo in the app's Documents/Photos folder.
    var photoFile: String?
    /// What the photo shows, as the server described it ("[photo: selfie, …]").
    var caption: String?
    /// The photo she announced, kept so a failed photo can be retried.
    var photoRequest: Data?
    var createdAt: Date

    enum Kind: String {
        case text
        case photo
        case pendingPhoto
        case failedPhoto
    }

    init(
        id: UUID = UUID(),
        role: String,
        text: String,
        kind: Kind = .text,
        photoFile: String? = nil,
        caption: String? = nil,
        photoRequest: Data? = nil,
        createdAt: Date = .now
    ) {
        self.id = id
        self.role = role
        self.text = text
        self.kind = kind.rawValue
        self.photoFile = photoFile
        self.caption = caption
        self.photoRequest = photoRequest
        self.createdAt = createdAt
    }

    var messageKind: Kind { Kind(rawValue: kind) ?? .text }
    var isUser: Bool { role == "user" }

    var snapshot: MessageSnapshot {
        MessageSnapshot(role: role, text: text, kind: messageKind, caption: caption)
    }
}

/// Something she should remember about the user. Sent with every message.
@Model
final class Memory {
    @Attribute(.unique) var id: UUID
    var content: String
    var createdAt: Date

    init(id: UUID = UUID(), content: String, createdAt: Date = .now) {
        self.id = id
        self.content = content
        self.createdAt = createdAt
    }
}
