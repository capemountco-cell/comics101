import SwiftData
import SwiftUI

/// The navigation menu (the "Menu" reference design).
struct MenuSheet: View {
    let messageCount: Int
    let photoCount: Int
    /// Closes the menu and opens the chosen screen (nil: back to the chat).
    let open: (Sheet?) -> Void

    @Query private var memories: [Memory]
    @AppStorage("avatarFile") private var avatarFile = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                Avatar(file: avatarFile, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Elena").font(.system(size: 17, weight: .semibold))
                    Text("photographer · lisbon")
                        .font(Theme.mono(11))
                        .foregroundStyle(Theme.meta)
                }
                Spacer()
                IconButton(systemName: "xmark", label: "Close menu") { open(nil) }
            }
            .padding(.bottom, 22)

            Text("NAVIGATION")
                .font(Theme.mono(11))
                .foregroundStyle(Theme.meta)
                .padding(.bottom, 8)

            VStack(spacing: 4) {
                MenuRow(icon: "bubble.left.and.bubble.right", title: "Main chat", count: messageCount, dot: Theme.green) {
                    open(nil)
                }
                MenuRow(icon: "photo.on.rectangle", title: "Photos", count: photoCount, dot: Theme.yellow) {
                    open(.photos)
                }
                MenuRow(icon: "sparkles", title: "Memories", count: memories.count, dot: Theme.blue) {
                    open(.memories)
                }
            }

            Divider().overlay(Theme.divider).padding(.vertical, 14)

            MenuRow(icon: "gearshape", title: "Settings", count: nil, dot: nil) { open(.settings) }

            Spacer(minLength: 0)
        }
        .padding(20)
        .foregroundStyle(Theme.text)
    }
}

private struct MenuRow: View {
    let icon: String
    let title: String
    let count: Int?
    let dot: Color?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.muted)
                    .frame(width: 24)
                Text(title).font(.system(size: 15))
                Spacer()
                if let dot { Dot(color: dot, size: 6) }
                if let count {
                    Text("\(count)")
                        .font(Theme.mono(11))
                        .foregroundStyle(Theme.meta)
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 48)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.border, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
