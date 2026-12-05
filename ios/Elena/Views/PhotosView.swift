import SwiftUI

/// Every photo she has sent, newest first.
struct PhotosView: View {
    let messages: [Message]
    let onOpen: (Message) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SheetTitle(title: "Photos", meta: "\(messages.count) from Elena")
            if messages.isEmpty {
                EmptyState(
                    icon: "photo.on.rectangle",
                    text: "No photos yet. Ask her for one: she sends a pic whenever you ask.")
            } else {
                ScrollView {
                    LazyVGrid(columns: columns, spacing: 6) {
                        ForEach(messages.reversed()) { message in
                            Button { onOpen(message) } label: {
                                Color.clear
                                    .aspectRatio(0.75, contentMode: .fit)
                                    .overlay {
                                        if let file = message.photoFile, let image = PhotoStorage.shared.image(file) {
                                            Image(uiImage: image).resizable().scaledToFill()
                                        } else {
                                            Theme.card
                                        }
                                    }
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Photo: \(Conversation.shortCaption(message.caption))")
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 16)
                }
            }
        }
        .foregroundStyle(Theme.text)
    }
}

/// One photo full screen: share or save it, or make it her picture in the chat header.
struct PhotoViewer: View {
    let message: Message
    let onClose: () -> Void

    @AppStorage("avatarFile") private var avatarFile = ""
    @State private var savedAsAvatar = false

    private var image: UIImage? { message.photoFile.flatMap { PhotoStorage.shared.image($0) } }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .ignoresSafeArea()
                    .accessibilityLabel(Conversation.shortCaption(message.caption))
            }
            VStack {
                HStack {
                    IconButton(systemName: "xmark", tint: Theme.text, label: "Close", action: onClose)
                    Spacer()
                    if let image {
                        ShareLink(
                            item: Image(uiImage: image),
                            preview: SharePreview("Elena", image: Image(uiImage: image))
                        ) {
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 17, weight: .medium))
                                .foregroundStyle(Theme.text)
                                .frame(width: 44, height: 44)
                                .background(Theme.button, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.border, lineWidth: 1))
                        }
                        .accessibilityLabel("Share or save")
                    }
                }
                Spacer()
                VStack(alignment: .leading, spacing: 12) {
                    Text(Conversation.shortCaption(message.caption))
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.secondaryText)
                    Button {
                        avatarFile = message.photoFile ?? ""
                        savedAsAvatar = true
                    } label: {
                        Text(isAvatar ? "Her contact photo ♡" : "Use as her contact photo")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.background)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(Theme.text, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(isAvatar)
                }
                .padding(14)
                .background(Theme.card.opacity(0.92), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.border, lineWidth: 1))
            }
            .padding(16)
        }
        .sensoryFeedback(.success, trigger: savedAsAvatar)
    }

    private var isAvatar: Bool { !avatarFile.isEmpty && avatarFile == message.photoFile }
}

struct SheetTitle: View {
    let title: String
    let meta: String

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.system(size: 30, weight: .medium))
                .tracking(-0.9)
            Spacer()
            Text(meta)
                .font(Theme.mono(11))
                .foregroundStyle(Theme.meta)
        }
        .padding(.horizontal, 16)
        .padding(.top, 24)
        .padding(.bottom, 16)
    }
}

struct EmptyState: View {
    let icon: String
    let text: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 28))
                .foregroundStyle(Theme.faint)
            Text(text)
                .font(.system(size: 15))
                .foregroundStyle(Theme.meta)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(32)
    }
}
