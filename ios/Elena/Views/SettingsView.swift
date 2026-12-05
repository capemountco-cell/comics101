import SwiftData
import SwiftUI

/// Things she remembers about the user. They're sent with every message.
struct MemoriesView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Memory.createdAt) private var memories: [Memory]
    @State private var draft = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SheetTitle(title: "Memories", meta: "\(memories.count) saved")
            Text("Tell her things to remember about you: your job, your dog's name, what you're into.")
                .font(.system(size: 13))
                .foregroundStyle(Theme.meta)
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            HStack(spacing: 8) {
                TextField("", text: $draft, prompt: Text("e.g. I work night shifts").foregroundColor(Theme.meta))
                    .font(.system(size: 15))
                    .submitLabel(.done)
                    .onSubmit(add)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 48)
                    .background(Theme.button, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.composerBorder, lineWidth: 1))
                Button(action: add) {
                    Image(systemName: "plus")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(Theme.background)
                        .frame(width: 48, height: 48)
                        .background(Theme.text, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Add memory")
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 12)

            if memories.isEmpty {
                EmptyState(icon: "sparkles", text: "Nothing saved yet.")
            } else {
                List {
                    ForEach(memories) { memory in
                        HStack(spacing: 10) {
                            Dot(color: Theme.blue, size: 6)
                            Text(memory.content).font(.system(size: 15))
                        }
                        .frame(minHeight: 44)
                        .listRowBackground(Theme.card)
                        .listRowSeparatorTint(Theme.border)
                    }
                    .onDelete { offsets in
                        for i in offsets { context.delete(memories[i]) }
                        try? context.save()
                    }
                }
                .scrollContentBackground(.hidden)
                .listStyle(.insetGrouped)
            }
        }
        .foregroundStyle(Theme.text)
    }

    private func add() {
        let text = String(draft.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300))
        guard !text.isEmpty else { return }
        context.insert(Memory(content: text))
        try? context.save()
        draft = ""
    }
}

struct SettingsView: View {
    let onClear: () -> Void

    @AppStorage("userName") private var userName = ""
    @AppStorage("avatarFile") private var avatarFile = ""
    @State private var confirmClear = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SheetTitle(title: "Settings", meta: "v\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0")")
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    SettingsSection(title: "YOUR NAME") {
                        TextField("", text: $userName, prompt: Text("What she calls you").foregroundColor(Theme.meta))
                            .font(.system(size: 15))
                            .textInputAutocapitalization(.words)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 48)
                            .background(Theme.button, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.composerBorder, lineWidth: 1))
                    }
                    SettingsSection(title: "HER CONTACT PHOTO") {
                        HStack(spacing: 12) {
                            Avatar(file: avatarFile, size: 48)
                            Text(avatarFile.isEmpty ? "Default photo. Open any photo she sends to use it here." : "One of her photos.")
                                .font(.system(size: 13))
                                .foregroundStyle(Theme.meta)
                            Spacer()
                            if !avatarFile.isEmpty {
                                Button("Reset") { avatarFile = "" }
                                    .font(.system(size: 14, weight: .medium))
                                    .frame(minWidth: 44, minHeight: 44)
                            }
                        }
                    }
                    SettingsSection(title: "CHAT") {
                        Button(role: .destructive) { confirmClear = true } label: {
                            Text("Clear chat and photos")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(Theme.red)
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                    Text("Elena is a fictional AI character for adults. Your chats, photos and memories are stored only on this phone; each message is sent to her server to write her reply and isn't kept there.")
                        .font(.system(size: 12))
                        .foregroundStyle(Theme.meta)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
        }
        .foregroundStyle(Theme.text)
        .confirmationDialog("Clear the whole chat?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Clear chat and photos", role: .destructive) {
                avatarFile = ""
                onClear()
            }
        } message: {
            Text("Every message and photo on this phone is deleted. Memories stay.")
        }
    }
}

private struct SettingsSection<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(Theme.mono(11))
                .foregroundStyle(Theme.meta)
            content
        }
    }
}
