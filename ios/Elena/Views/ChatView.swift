import SwiftUI
import UniformTypeIdentifiers

/// The main chat (/): header, messages, composer, and every sheet the chat opens.
struct ChatView: View {
    @Environment(AppModel.self) private var model
    let onLogin: () -> Void
    var onBack: (() -> Void)? = nil

    @State private var input = ""
    @State private var menuOpen = false
    @State private var memoriesOpen = false
    @State private var personalOpen = false
    @State private var callOpen = false
    @State private var callStartsOnVoicemails = false
    @State private var settingsOpen = false
    @State private var viewerIndex: Int?
    @State private var confirmDelete = false
    @State private var importing = false
    @State private var importForUnreadable = false
    @State private var shareURL: URL?
    @State private var showHint = true
    @FocusState private var inputFocused: Bool

    var body: some View {
        @Bindable var model = model
        VStack(spacing: 0) {
            header
            if model.unreadable {
                unreadableCard
                Spacer()
            } else {
                messageList
                footer
            }
        }
        .background(Theme.background)
        .toolbar(.hidden, for: .navigationBar)
        .overlay(alignment: .top) {
            if let t = model.toast {
                ToastView(text: t.text).padding(.top, 72).transition(.opacity.combined(with: .move(edge: .top)))
                    .id(t.id)
            }
        }
        .animation(.easeOut(duration: 0.2), value: model.toast)
        .task {
            await model.start()
            // From the Calls tab: her call screen or her voicemails.
            if let open = model.pendingOpen {
                model.pendingOpen = nil
                callStartsOnVoicemails = open == "voicemails"
                callOpen = true
            }
            if model.justLoggedIn, model.loggedIn {
                model.justLoggedIn = false
                model.show("Logged in · your private chat is open", ms: 2600)
            }
            try? await Task.sleep(for: .seconds(Companion.personalHint))
            showHint = false
        }
        .navigationDestination(isPresented: $settingsOpen) { SettingsView() }
        .glassSheet(isPresented: $menuOpen) { menu }
        .glassSheet(isPresented: $memoriesOpen) { MemoriesSheet(onBackUp: backUp, onRestore: { importForUnreadable = false; importing = true }, onDelete: { memoriesOpen = false; confirmDelete = true }) }
        .glassSheet(isPresented: $personalOpen) { PersonalSheet(onClose: { personalOpen = false }) }
        .sheet(item: $model.walletPrompt) { prompt in WalletSheet(prompt: prompt) }
        .sheet(item: Binding(get: { model.checkoutURL.map(IdentifiedURL.init) }, set: { if $0 == nil { model.checkoutURL = nil } })) { item in
            CheckoutView(url: item.url) { returned in Task { await model.checkoutReturned(returned) } }
        }
        .sheet(item: Binding(get: { shareURL.map(IdentifiedURL.init) }, set: { if $0 == nil { shareURL = nil } })) { item in
            ShareSheet(items: [item.url])
        }
        .fullScreenCover(isPresented: $callOpen) {
            CallScreen(startOnVoicemails: callStartsOnVoicemails, onClose: { callOpen = false })
        }
        .fullScreenCover(item: Binding(get: { viewerIndex.map(IdentifiedInt.init) }, set: { viewerIndex = $0?.value })) { item in
            PhotoViewer(startIndex: item.value, onClose: { viewerIndex = nil })
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            guard case .success(let url) = result else { return }
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else { model.show("Couldn't read that backup.", ms: 2600); return }
            if importForUnreadable { Task { await model.restoreUnreadable(data) } } else { model.importBackup(data); memoriesOpen = false }
        }
        .alert("Delete this chat?", isPresented: $confirmDelete) {
            Button("Delete", role: .destructive) { menuOpen = false; memoriesOpen = false; Task { await model.deleteChat() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Every message, photo and memory in it will be removed from this device. This can't be undone.")
        }
    }

    // MARK: Header

    private var header: some View {
        HStack(spacing: 12) {
            if let onBack {
                Button(action: onBack) {
                    Image(systemName: "chevron.left").font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 32, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Back to chats")
            }
            Button { settingsOpen = true } label: {
                HStack(spacing: 12) {
                    ZStack(alignment: .bottomTrailing) {
                        Avatar(image: model.avatar, name: model.herName)
                        if model.loggedIn {
                            Image(systemName: "lock.fill").font(.system(size: 8, weight: .bold)).foregroundStyle(.black)
                                .frame(width: 18, height: 18).background(.white, in: Circle())
                                .overlay(Circle().stroke(Theme.background, lineWidth: 2))
                                .offset(x: 4, y: 4)
                        } else {
                            Circle().fill(Theme.green).frame(width: 10, height: 10)
                                .overlay(Circle().stroke(Theme.background, lineWidth: 2))
                                .offset(x: 2, y: 2)
                        }
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.herName).font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                        Text(status).font(Theme.mono(11))
                            .foregroundStyle(model.sending || !model.loggedIn ? Theme.green : .white.opacity(0.6))
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Customize \(model.herName)")
            Spacer()
            IconButton(systemName: "phone", tint: .white, label: "Call \(model.herName)") {
                callStartsOnVoicemails = false
                callOpen = true
            }
            .disabled(!model.ready)
            IconButton(systemName: "ellipsis", tint: .white, label: "Menu") { menuOpen = true }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.divider).frame(height: 1) }
    }

    private var status: String {
        if model.sending { return "typing…" }
        if model.loggedIn {
            if let n = model.userName, !n.isEmpty { return "Private chat · \(n)" }
            return "Private chat"
        }
        return "online"
    }

    // MARK: Cards

    private var loginTip: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "checkmark.shield").font(.system(size: 20)).foregroundStyle(.white.opacity(0.8))
            VStack(alignment: .leading, spacing: 4) {
                Text("Keep your chats private").font(.system(size: 15, weight: .semibold))
                Text("Log in with a pattern to save a private chat only you can open. No email or password.")
                    .font(.system(size: 13)).foregroundStyle(.white.opacity(0.65))
            }
            Spacer(minLength: 0)
            Button { model.dismissLoginTip() } label: {
                Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.6))
                    .frame(width: 32, height: 32)
            }
            .accessibilityLabel("Dismiss")
        }
        .padding(14)
        .background(Theme.sheet, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
        .contentShape(Rectangle())
        .onTapGesture(perform: onLogin)
    }

    private var unreadableCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Your saved chat couldn't be opened").font(.system(size: 17, weight: .semibold))
            Text("The messages are still on this device, but the key that unlocks them is missing. If you have a backup file, restore it below. Otherwise you can start over.")
                .font(.system(size: 14)).foregroundStyle(.white.opacity(0.7))
            PrimaryButton(title: "Start a new chat", height: 48) { Task { await model.startOverUnreadable() } }
            SecondaryButton(title: "Restore a backup", height: 48) { importForUnreadable = true; importing = true }
        }
        .padding(16)
        .background(Theme.sheet, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
        .padding(16)
    }

    // MARK: Messages

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    if !model.loggedIn && !model.loginTipDismissed && model.ready && model.openChatId == AppModel.mainChat {
                        loginTip.padding(.bottom, 8)
                    }
                    ForEach(model.visibleMessages) { m in
                        MessageRow(message: m, onPhoto: { open(photo: m) }, onCall: {
                            callStartsOnVoicemails = true
                            callOpen = true
                        })
                        .id(m.id)
                    }
                    if !model.draft.isEmpty {
                        TextBubble(text: model.draft, role: .assistant, copyable: false)
                    }
                    if model.photoConfirm { photoConfirm }
                    if model.photoPending, let p = model.progress {
                        PhotoProgressView(progress: p, name: model.herName)
                    }
                    if model.sending && model.draft.isEmpty && !model.photoPending {
                        TypingIndicator()
                    }
                    Color.clear.frame(height: 1).id("bottom")
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: 672)
                .frame(maxWidth: .infinity)
            }
            .defaultScrollAnchor(.bottom)
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.messages.count) { scrollDown(proxy) }
            .onChange(of: model.draft) { scrollDown(proxy, animated: false) }
            .onChange(of: model.photoPending) { scrollDown(proxy) }
            .onChange(of: model.photoConfirm) { scrollDown(proxy) }
        }
    }

    private func scrollDown(_ proxy: ScrollViewProxy, animated: Bool = true) {
        if animated { withAnimation(.easeOut(duration: 0.25)) { proxy.scrollTo("bottom", anchor: .bottom) } }
        else { proxy.scrollTo("bottom", anchor: .bottom) }
    }

    private func open(photo m: StoredMessage) {
        viewerIndex = model.photos.firstIndex { $0.id == m.id } ?? 0
    }

    private var photoConfirm: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextBubble(text: "you just saw a photo of me, \(model.userName ?? "babe") 😘 want another one like it?", role: .assistant, copyable: false)
            HStack(spacing: 8) {
                Button("Yes, a similar one") { Task { await model.send(Companion.askSimilar) } }
                    .font(.system(size: 14, weight: .medium)).foregroundStyle(Theme.ink)
                    .padding(.horizontal, 14).frame(height: 40)
                    .background(Theme.text, in: RoundedRectangle(cornerRadius: 12))
                Button("Something new") { Task { await model.send(Companion.askPhoto) } }
                    .font(.system(size: 14, weight: .medium)).foregroundStyle(.white)
                    .padding(.horizontal, 14).frame(height: 40)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.chipBorder))
                Button("Not now") { model.photoConfirm = false }
                    .font(.system(size: 14)).foregroundStyle(.white.opacity(0.6))
                    .padding(.horizontal, 8).frame(height: 40)
            }
            .buttonStyle(PressStyle())
        }
    }

    // MARK: Footer

    private var footer: some View {
        VStack(spacing: 8) {
            if let error = model.error {
                HStack(spacing: 10) {
                    Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText)
                    Spacer(minLength: 0)
                    if model.retry != nil {
                        Button("Try again") { Task { await model.retryNow() } }
                            .font(.system(size: 14, weight: .semibold)).foregroundStyle(.black)
                            .padding(.horizontal, 14).frame(height: 40)
                            .background(.white, in: RoundedRectangle(cornerRadius: 12))
                    }
                }
                .padding(.horizontal, 4)
            }
            if showHint && model.ready {
                Button { personalOpen = true } label: {
                    Label("Personal photo & voice note", systemImage: "pencil.line")
                        .font(.system(size: 14, weight: .medium)).foregroundStyle(.white)
                        .padding(.horizontal, 16).frame(height: 44)
                        .background(Theme.button, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
                }
                .buttonStyle(PressStyle())
                .disabled(model.ordering)
            }
            composer
        }
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 8)
    }

    private var composer: some View {
        HStack(spacing: 6) {
            Button { Task { await model.askPhoto() } } label: {
                Image(systemName: "camera").font(.system(size: 18)).foregroundStyle(.white.opacity(0.7))
                    .frame(width: 44, height: 44)
            }
            .disabled(model.sending)
            .accessibilityLabel("Ask for a photo")
            TextField("Message \(model.herName)", text: $input)
                .font(.system(size: 16))
                .autocorrectionDisabled(false)
                .focused($inputFocused)
                .submitLabel(.send)
                .onSubmit(sendInput)
                .onChange(of: input) { _, v in if v.count > 4000 { input = String(v.prefix(4000)) } }
            Button(action: sendInput) {
                HStack(spacing: 4) {
                    Text("Send").font(.system(size: 14, weight: .medium))
                    Image(systemName: "arrow.right").font(.system(size: 13, weight: .semibold))
                }
                .foregroundStyle(Theme.ink)
                .padding(.horizontal, 14).frame(height: 44)
                .background(Theme.text, in: RoundedRectangle(cornerRadius: 12))
                .opacity(canSend ? 1 : 0.4)
            }
            .buttonStyle(PressStyle(scale: 0.95))
            .disabled(!canSend)
        }
        .padding(6)
        .background(Theme.button, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.composerBorder))
    }

    private var canSend: Bool {
        !model.sending && model.ready && !input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func sendInput() {
        guard canSend else { return }
        let text = input
        input = ""
        Task { await model.send(text) }
    }

    // MARK: Menu

    private var menu: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(model.loggedIn ? "Private chat" : "Main chat").font(.system(size: 22, weight: .semibold)).padding(.trailing, 48)
                .padding(.bottom, 4)
            if model.loggedIn {
                MenuRow(icon: "rectangle.portrait.and.arrow.right", title: "Log out") {
                    menuOpen = false
                    Task { await model.logOut() }
                }
            } else {
                MenuRow(icon: "key", title: "Log in to a private chat") { menuOpen = false; onLogin() }
            }
            MenuRow(icon: "brain", title: "What \(model.herName) remembers") {
                menuOpen = false
                Task { try? await Task.sleep(for: .milliseconds(350)); memoriesOpen = true }
            }
            MenuRow(icon: "pencil.line", title: "Personal photo & voice note") {
                menuOpen = false
                Task { try? await Task.sleep(for: .milliseconds(350)); personalOpen = true }
            }
            if model.wallet.enabled {
                MenuRow(icon: "circle.circle", title: "Coins", tint: Theme.gold, trailing: "\(model.wallet.balance)") {
                    menuOpen = false
                    Task { try? await Task.sleep(for: .milliseconds(350)); model.walletPrompt = WalletPrompt(reason: .browse) }
                }
            }
            MenuRow(icon: "sparkles", title: "Customize \(model.herName)") { menuOpen = false; settingsOpen = true }
            MenuRow(icon: "trash", title: "Delete this chat", tint: Theme.errorText, textTint: Theme.errorText) {
                confirmDelete = true
            }
        }
    }

    private func backUp() {
        shareURL = model.exportBackup()
    }
}

struct MenuRow: View {
    let icon: String
    let title: String
    var tint: Color = .white.opacity(0.75)
    var textTint: Color = .white
    var trailing: String?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.system(size: 18)).foregroundStyle(tint).frame(width: 24)
                Text(title).font(.system(size: 16, weight: .semibold)).foregroundStyle(textTint)
                Spacer()
                if let trailing { Text(trailing).font(Theme.mono(13)).foregroundStyle(.white.opacity(0.6)) }
            }
            .padding(.horizontal, 12)
            .frame(height: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(MenuRowStyle())
    }
}

private struct MenuRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? Color.white.opacity(0.06) : .clear, in: RoundedRectangle(cornerRadius: 16))
            .scaleEffect(configuration.isPressed ? 0.99 : 1)
    }
}

struct IdentifiedURL: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

struct IdentifiedInt: Identifiable {
    let value: Int
    var id: Int { value }
}

/// The system share sheet (backups, saving photos).
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}
