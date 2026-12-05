import SwiftData
import SwiftUI

enum Sheet: String, Identifiable {
    case menu, photos, memories, settings
    var id: String { rawValue }
}

/// The main chat with her: header, messages and photos, quick replies and the composer.
struct ChatView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Message.createdAt) private var messages: [Message]
    @AppStorage("userName") private var userName = ""
    @AppStorage("avatarFile") private var avatarFile = ""

    @State private var store = ChatStore()
    @State private var draft = ""
    @State private var sheet: Sheet?
    @State private var viewing: Message?
    @FocusState private var composerFocused: Bool

    private var photoCount: Int { messages.filter { $0.messageKind == .photo }.count }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider().overlay(Theme.divider)
            messageList
            if let error = store.errorMessage {
                ErrorBanner(text: error) { store.errorMessage = nil }
            }
            chips
            composer
        }
        .background(Theme.background)
        .task {
            store.ensureOpener(in: context)
            recoverUnfinishedPhotos()
        }
        .sheet(item: $sheet) { which in
            sheetView(which)
                .presentationBackground(Theme.background)
                .presentationDragIndicator(.visible)
        }
        .fullScreenCover(item: $viewing) { message in
            PhotoViewer(message: message, onClose: { viewing = nil })
        }
    }

    // MARK: Header

    private var header: some View {
        HStack(spacing: 12) {
            IconButton(systemName: "line.3.horizontal", label: "Menu") { sheet = .menu }
            Avatar(file: avatarFile, size: 40)
                .overlay(alignment: .bottomTrailing) {
                    Circle()
                        .fill(Theme.green)
                        .frame(width: 10, height: 10)
                        .overlay(Circle().stroke(Theme.background, lineWidth: 2))
                        .offset(x: 2, y: 2)
                }
            VStack(alignment: .leading, spacing: 2) {
                Text("Elena")
                    .font(.system(size: 17, weight: .semibold))
                    .tracking(-0.2)
                Text(store.isTyping ? "online · typing…" : "online")
                    .font(Theme.mono(11))
                    .foregroundStyle(Theme.green)
            }
            Spacer(minLength: 0)
            IconButton(systemName: "photo.on.rectangle", tint: Theme.text, label: "Photos") { sheet = .photos }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 14)
    }

    // MARK: Messages

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    dayTitle
                    ForEach(messages) { message in
                        MessageRow(
                            message: message,
                            onOpen: { viewing = message },
                            onRetry: { Task { await store.retry(message, in: context) } }
                        )
                        .id(message.id)
                    }
                    if store.isTyping {
                        TypingIndicator().id("typing")
                    }
                    Color.clear.frame(height: 1).id("bottom")
                }
                .padding(.horizontal, 16)
                .padding(.top, 18)
                .padding(.bottom, 12)
            }
            .scrollDismissesKeyboard(.interactively)
            .onAppear { proxy.scrollTo("bottom", anchor: .bottom) }
            .onChange(of: messages.count) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("bottom", anchor: .bottom) }
            }
            .onChange(of: store.isTyping) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("bottom", anchor: .bottom) }
            }
            .onChange(of: messages.last?.kind) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("bottom", anchor: .bottom) }
            }
        }
    }

    private var dayTitle: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("Today")
                .font(.system(size: 30, weight: .medium))
                .tracking(-0.9)
            Text(Date.now.formatted(.dateTime.weekday(.abbreviated)))
                .font(.system(size: 30, weight: .medium))
                .tracking(-0.9)
                .foregroundStyle(Theme.faint)
            Spacer()
            Text("\(photoCount) photo\(photoCount == 1 ? "" : "s")")
                .font(Theme.mono(11))
                .foregroundStyle(Theme.meta)
        }
        .padding(.bottom, 4)
    }

    // MARK: Quick replies and composer

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Chip(title: "Ask for a photo", color: Theme.yellow) { send(Conversation.photoAsk) }
                Chip(title: "Say hi", color: Theme.pink) { send(Conversation.greeting(at: .now)) }
                Chip(title: "Memories", color: Theme.blue) { sheet = .memories }
            }
            .padding(.horizontal, 16)
        }
        .padding(.bottom, 10)
    }

    private var composer: some View {
        HStack(spacing: 10) {
            TextField("", text: $draft, prompt: Text("Message Elena").foregroundColor(Theme.meta), axis: .vertical)
                .lineLimit(1...4)
                .font(.system(size: 15))
                .foregroundStyle(Theme.text)
                .focused($composerFocused)
                .submitLabel(.send)
                .onSubmit { sendDraft() }
                .accessibilityLabel("Message Elena")
            Button(action: sendDraft) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.background)
                    .frame(width: 44, height: 44)
                    .background(Theme.text, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .opacity(canSend ? 1 : 0.4)
            }
            .buttonStyle(.plain)
            .disabled(!canSend)
            .accessibilityLabel("Send")
        }
        .padding(.leading, 16)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .frame(minHeight: 52)
        .background(Theme.button, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.composerBorder, lineWidth: 1))
        .padding(.horizontal, 16)
        .padding(.bottom, 12)
    }

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !store.isTyping
    }

    private func sendDraft() {
        guard canSend else { return }
        let text = draft
        draft = ""
        send(text)
    }

    private func send(_ text: String) {
        Task { await store.send(text, userName: Conversation.cleanName(userName), in: context) }
    }

    /// A photo that was still on its way when the app closed can't arrive any more: offer a retry.
    private func recoverUnfinishedPhotos() {
        guard !store.isTyping else { return }
        for m in messages where m.messageKind == .pendingPhoto {
            m.kind = Message.Kind.failedPhoto.rawValue
            m.text = "that photo got lost on the way. tap to try again?"
        }
        try? context.save()
    }

    @ViewBuilder
    private func sheetView(_ which: Sheet) -> some View {
        switch which {
        case .menu:
            MenuSheet(
                messageCount: messages.count,
                photoCount: photoCount,
                open: { next in
                    sheet = nil
                    if let next {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { sheet = next }
                    }
                }
            )
            .presentationDetents([.medium, .large])
        case .photos:
            PhotosView(messages: messages.filter { $0.messageKind == .photo }) { message in
                sheet = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { viewing = message }
            }
        case .memories:
            MemoriesView()
        case .settings:
            SettingsView(onClear: { store.clear(in: context) })
        }
    }
}

// MARK: - Pieces

struct Avatar: View {
    let file: String
    var size: CGFloat = 40

    var body: some View {
        Group {
            if !file.isEmpty, let image = PhotoStorage.shared.image(file) {
                Image(uiImage: image).resizable().scaledToFill()
            } else if let image = Bundled.image(Bundled.collage[0]) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Theme.card
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
        .accessibilityHidden(true)
    }
}

struct MessageRow: View {
    let message: Message
    let onOpen: () -> Void
    let onRetry: () -> Void

    var body: some View {
        switch message.messageKind {
        case .text:
            Bubble(text: message.text, isUser: message.isUser)
        case .photo:
            PhotoCard(message: message, onOpen: onOpen)
        case .pendingPhoto:
            PendingPhotoCard()
        case .failedPhoto:
            Button(action: onRetry) {
                HStack(spacing: 10) {
                    Text(message.text)
                        .font(.system(size: 15))
                        .foregroundStyle(Theme.text)
                        .multilineTextAlignment(.leading)
                    Image(systemName: "arrow.clockwise")
                        .foregroundStyle(Theme.meta)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 11)
                .frame(minHeight: 44)
                .background(Theme.card, in: UnevenRoundedRectangle(cornerRadii: .init(topLeading: 16, bottomLeading: 6, bottomTrailing: 16, topTrailing: 16), style: .continuous))
                .overlay(UnevenRoundedRectangle(cornerRadii: .init(topLeading: 16, bottomLeading: 6, bottomTrailing: 16, topTrailing: 16), style: .continuous).stroke(Theme.border, lineWidth: 1))
            }
            .buttonStyle(.plain)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityHint("Tries the photo again")
        }
    }
}

struct Bubble: View {
    let text: String
    let isUser: Bool

    var body: some View {
        let shape = UnevenRoundedRectangle(
            cornerRadii: isUser
                ? .init(topLeading: 16, bottomLeading: 16, bottomTrailing: 6, topTrailing: 16)
                : .init(topLeading: 16, bottomLeading: 6, bottomTrailing: 16, topTrailing: 16),
            style: .continuous)
        HStack {
            if isUser { Spacer(minLength: 60) }
            Text(text)
                .font(.system(size: 15))
                .lineSpacing(3)
                .foregroundStyle(isUser ? Theme.background : Theme.text)
                .padding(.horizontal, 14)
                .padding(.vertical, 11)
                .background(isUser ? Theme.text : Theme.card, in: shape)
                .overlay(shape.stroke(isUser ? Color.clear : Theme.border, lineWidth: 1))
                .textSelection(.enabled)
            if !isUser { Spacer(minLength: 60) }
        }
    }
}

struct PhotoCard: View {
    let message: Message

    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 8) {
                Group {
                    if let file = message.photoFile, let image = PhotoStorage.shared.image(file) {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        Theme.button
                    }
                }
                .frame(width: 220, height: 280)
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                HStack {
                    Text(Conversation.shortCaption(message.caption))
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.secondaryText)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Text(message.createdAt.formatted(date: .omitted, time: .shortened))
                        .font(Theme.mono(11))
                        .foregroundStyle(Theme.meta)
                }
                .padding(.horizontal, 6)
                .padding(.bottom, 4)
            }
            .padding(6)
            .frame(width: 232)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Photo: \(Conversation.shortCaption(message.caption))")
    }
}

struct PendingPhotoCard: View {
    @State private var pulse = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            RoundedRectangle(cornerRadius: 11, style: .continuous)
                .fill(Theme.button)
                .frame(width: 220, height: 280)
                .overlay {
                    VStack(spacing: 10) {
                        ProgressView().tint(Theme.meta)
                        Text("sending a photo…")
                            .font(Theme.mono(11))
                            .foregroundStyle(Theme.meta)
                    }
                }
                .opacity(pulse ? 0.6 : 1)
            Text("this can take up to a minute")
                .font(Theme.mono(11))
                .foregroundStyle(Theme.faint)
                .padding(.horizontal, 6)
                .padding(.bottom, 4)
        }
        .padding(6)
        .frame(width: 232)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
        .onAppear {
            withAnimation(.easeInOut(duration: 1).repeatForever(autoreverses: true)) { pulse = true }
        }
    }
}

struct TypingIndicator: View {
    @State private var phase = 0
    private let timer = Timer.publish(every: 0.35, on: .main, in: .common).autoconnect()
    private let shades = [Theme.meta, Theme.faint, Color(hex: 0x4A4A4E)]

    var body: some View {
        HStack(spacing: 5) {
            ForEach(0..<3) { i in
                Circle().fill(shades[(i + phase) % 3]).frame(width: 6, height: 6)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
        .onReceive(timer) { _ in phase = (phase + 2) % 3 }
        .accessibilityLabel("Elena is typing")
    }
}

struct Chip: View {
    let title: String
    let color: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Dot(color: color)
                Text(title)
                    .font(.system(size: 13))
                    .foregroundStyle(Theme.secondaryText)
            }
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(Theme.button, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Theme.border, lineWidth: 1))
            .contentShape(Rectangle().inset(by: -5))
            .frame(minHeight: 44)
        }
        .buttonStyle(.plain)
    }
}

struct ErrorBanner: View {
    let text: String
    let onClose: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Dot(color: Theme.red)
            Text(text)
                .font(.system(size: 13))
                .foregroundStyle(Theme.secondaryText)
            Spacer()
            Button(action: onClose) {
                Image(systemName: "xmark")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Theme.meta)
                    .frame(width: 44, height: 44)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Dismiss")
        }
        .padding(.leading, 14)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.border, lineWidth: 1))
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
    }
}
