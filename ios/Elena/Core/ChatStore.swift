import Foundation
import Observation
import SwiftData

/// Sends messages, receives her replies and photos, and stores everything with SwiftData.
@MainActor
@Observable
final class ChatStore {
    private let service: ElenaService
    private let photos: PhotoStorage

    var isTyping = false
    var errorMessage: String?

    init(service: ElenaService = ElenaAPI(), photos: PhotoStorage = .shared) {
        self.service = service
        self.photos = photos
    }

    /// Her first message, added once to an empty chat.
    func ensureOpener(in context: ModelContext) {
        let count = (try? context.fetchCount(FetchDescriptor<Message>())) ?? 0
        guard count == 0 else { return }
        context.insert(Message(role: "assistant", text: Conversation.opener))
        try? context.save()
    }

    func allMessages(in context: ModelContext) -> [Message] {
        let sort = FetchDescriptor<Message>(sortBy: [SortDescriptor(\.createdAt)])
        return (try? context.fetch(sort)) ?? []
    }

    /// Sends one message and handles her reply, including any photo she decides to send.
    func send(_ raw: String, userName: String?, in context: ModelContext) async {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !isTyping else { return }
        errorMessage = nil

        let history = Conversation.turns(from: allMessages(in: context).map(\.snapshot))
        context.insert(Message(role: "user", text: text))
        try? context.save()

        let memories = ((try? context.fetch(FetchDescriptor<Memory>(sortBy: [SortDescriptor(\.createdAt)]))) ?? [])
            .map(\.content)

        isTyping = true
        defer { isTyping = false }
        do {
            let reply = try await service.chat(
                ChatInput(message: text, history: history, userName: userName, memories: memories))
            if !reply.text.isEmpty {
                context.insert(Message(role: "assistant", text: reply.text))
            }
            if let request = reply.photo {
                let pending = Message(
                    role: "assistant", text: "", kind: .pendingPhoto,
                    photoRequest: try? JSONEncoder().encode(request))
                context.insert(pending)
                try? context.save()
                isTyping = false
                await deliver(pending, request: request, in: context)
            } else {
                try? context.save()
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// Tries a photo that didn't send again.
    func retry(_ message: Message, in context: ModelContext) async {
        guard let data = message.photoRequest,
            let request = try? JSONDecoder().decode(PhotoRequest.self, from: data)
        else { return }
        message.kind = Message.Kind.pendingPhoto.rawValue
        message.text = ""
        try? context.save()
        await deliver(message, request: request, in: context)
    }

    private func deliver(_ message: Message, request: PhotoRequest, in context: ModelContext) async {
        let history = Conversation.turns(from: allMessages(in: context).map(\.snapshot))
        do {
            switch try await service.photo(request, history: history) {
            case .photo(let bytes, let caption, let note):
                message.photoFile = try photos.save(bytes, id: message.id)
                message.caption = caption
                message.kind = Message.Kind.photo.rawValue
                if let note, !note.isEmpty {
                    context.insert(Message(role: "assistant", text: note, createdAt: .now.addingTimeInterval(0.001)))
                }
            case .failed(let text):
                message.kind = Message.Kind.failedPhoto.rawValue
                message.text = text
            }
        } catch {
            message.kind = Message.Kind.failedPhoto.rawValue
            message.text = "ugh, the photo didn't send. tap to try again?"
            errorMessage = error.localizedDescription
        }
        try? context.save()
    }

    /// Deletes every message and photo, then starts again with her opener.
    func clear(in context: ModelContext) {
        for message in allMessages(in: context) { context.delete(message) }
        photos.deleteAll()
        try? context.save()
        ensureOpener(in: context)
    }
}
