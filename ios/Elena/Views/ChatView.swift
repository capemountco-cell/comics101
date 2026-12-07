import SwiftUI
import UniformTypeIdentifiers

/// The main chat (/): header, messages, composer, and every sheet the chat opens.
struct ChatView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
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
        .background(Light.bg)
        .toolbar(.hidden, for: .navigationBar)
        .overlay(alignment: .top) {
            if let t = model.toast {
                ToastView(text: t.text).padding(.top, 72).transition(.opacity.combined(with: .move(edge: .top)))
                    .id(t.id)
            }
        }
        .animation(.easeOut(duration: 0.2), value: model.toast)
        // Whatever she says while this chat is on screen counts as read on the Chats tab.
        .onChange(of: model.messages.count) { if scenePhase == .active { ChatSeen.mark(model.openChatId) } }
        .onChange(of: scenePhase) { _, p in if p == .active { ChatSeen.mark(model.openChatId) } }
        .task {
            await model.start()
            ChatSeen.mark(model.openChatId)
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
        }
        .navigationDestination(isPresented: $settingsOpen) { SettingsView().environment(\.colorScheme, .light) }
        .glassSheet(isPresented: $menuOpen) { menu }
        .glassSheet(isPresented: $memoriesOpen) { MemoriesSheet(onBackUp: backUp, onRestore: { importForUnreadable = false; importing = true }, onDelete: { memoriesOpen = false; confirmDelete = true }) }
        .glassSheet(isPresented: $personalOpen) { PersonalSheet(onClose: { personalOpen = false }) }
        .sheet(item: $model.walletPrompt) { prompt in WalletSheet(prompt: prompt).environment(\.colorScheme, .light) }
        .sheet(item: Binding(get: { model.checkoutURL.map(IdentifiedURL.init) }, set: { if $0 == nil { model.checkoutURL = nil } })) { item in
            CheckoutView(url: item.url) { returned in Task { await model.checkoutReturned(returned) } }
        }
        .sheet(item: Binding(get: { shareURL.map(IdentifiedURL.init) }, set: { if $0 == nil { shareURL = nil } })) { item in
            ShareSheet(items: [item.url])
        }
        .fullScreenCover(isPresented: $callOpen) {
            CallScreen(startOnVoicemails: callStartsOnVoicemails, onClose: { callOpen = false })
                .environment(\.colorScheme, .light)
        }
        .fullScreenCover(item: Binding(get: { viewerIndex.map(IdentifiedInt.init) }, set: { viewerIndex = $0?.value })) { item in
            PhotoViewer(startIndex: item.value, onClose: { viewerIndex = nil })
                .environment(\.colorScheme, .light)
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
                    Image(systemName: "chevron.left").font(.system(size: 20, weight: .bold)).foregroundStyle(Light.ink)
                        .frame(width: 32, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Back to chats")
            }
            Button { settingsOpen = true } label: {
                HStack(spacing: 12) {
                    ZStack(alignment: .bottomTrailing) {
                        Avatar(image: model.avatar, name: model.herName, size: 44, circle: true)
                        if model.loggedIn {
                            Image(systemName: "lock.fill").font(.system(size: 8, weight: .bold)).foregroundStyle(.white)
                                .frame(width: 18, height: 18).background(Light.ink, in: Circle())
                                .overlay(Circle().stroke(Light.bg, lineWidth: 2))
                                .offset(x: 4, y: 4)
                        } else {
                            Circle().fill(Light.green).frame(width: 12, height: 12)
                                .overlay(Circle().stroke(Light.bg, lineWidth: 2))
                                .offset(x: 2, y: 2)
                        }
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.herName).font(.system(size: 17, weight: .heavy)).foregroundStyle(Light.ink)
                        Text(status).font(.system(size: 12, weight: .bold))
                            .foregroundStyle(model.sending || !model.loggedIn ? Color(hex: 0x2E8A57) : Light.sub)
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Customize \(model.herName)")
            Spacer()
            LightCircleButton(systemName: "phone.fill", tint: Light.purple, label: "Call \(model.herName)") {
                callStartsOnVoicemails = false
                callOpen = true
            }
            .disabled(!model.ready)
            LightCircleButton(systemName: "ellipsis", tint: Light.ink, label: "Menu") { menuOpen = true }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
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
            Image(systemName: "checkmark.shield").font(.system(size: 20, weight: .semibold)).foregroundStyle(Light.purple)
            VStack(alignment: .leading, spacing: 4) {
                Text("Keep your chats private").font(.system(size: 15, weight: .heavy)).foregroundStyle(Light.ink)
                Text("Log in with a pattern to save a private chat only you can open. No email or password.")
                    .font(.system(size: 13, weight: .semibold)).foregroundStyle(Light.sub)
            }
            Spacer(minLength: 0)
            Button { model.dismissLoginTip() } label: {
                Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Color(hex: 0x8A86A0))
                    .frame(width: 32, height: 32)
            }
            .accessibilityLabel("Dismiss")
        }
        .padding(14)
        .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
        .contentShape(Rectangle())
        .onTapGesture(perform: onLogin)
    }

    private var unreadableCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Your saved chat couldn't be opened").font(.system(size: 17, weight: .bold)).foregroundStyle(Light.ink)
            Text("The messages are still on this device, but the key that unlocks them is missing. If you have a backup file, restore it below. Otherwise you can start over.")
                .font(.system(size: 14)).foregroundStyle(Light.sub)
            PrimaryButton(title: "Start a new chat", height: 48) { Task { await model.startOverUnreadable() } }
            SecondaryButton(title: "Restore a backup", height: 48) { importForUnreadable = true; importing = true }
        }
        .padding(16)
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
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
                    .font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                    .padding(.horizontal, 16).frame(height: 44)
                    .background(Light.purple, in: Capsule())
                Button("Something new") { Task { await model.send(Companion.askPhoto) } }
                    .font(.system(size: 14, weight: .bold)).foregroundStyle(Light.ink)
                    .padding(.horizontal, 16).frame(height: 44)
                    .background(.white, in: Capsule())
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                Button("Not now") { model.photoConfirm = false }
                    .font(.system(size: 14, weight: .bold)).foregroundStyle(Light.sub)
                    .padding(.horizontal, 8).frame(height: 44)
            }
            .buttonStyle(PressStyle())
        }
    }

    // MARK: Footer

    private var footer: some View {
        VStack(spacing: 8) {
            if let error = model.error {
                HStack(spacing: 10) {
                    Text(error).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color(hex: 0xC0262D))
                    Spacer(minLength: 0)
                    if model.retry != nil {
                        Button("Try again") { Task { await model.retryNow() } }
                            .font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                            .padding(.horizontal, 16).frame(height: 40)
                            .background(Light.ink, in: Capsule())
                    }
                }
                .padding(.horizontal, 4)
            }
            composer
        }
        .padding(.horizontal, 14)
        .padding(.top, 8)
        .padding(.bottom, 8)
    }

    private var composer: some View {
        HStack(spacing: 10) {
            Button { Task { await model.askPhoto() } } label: {
                Image(systemName: "camera").font(.system(size: 20, weight: .semibold)).foregroundStyle(Light.purple)
                    .frame(width: 52, height: 52)
                    .background(.white, in: Circle())
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
            }
            .buttonStyle(PressStyle(scale: 0.94))
            .disabled(model.sending)
            .accessibilityLabel("Ask for a photo")
            TextField("", text: $input, prompt: Text("Message \(model.herName)").foregroundStyle(Color(hex: 0x8A86A0)))
                .font(.system(size: 16))
                .foregroundStyle(Light.ink)
                .tint(Light.purple)
                .autocorrectionDisabled(false)
                .focused($inputFocused)
                .submitLabel(.send)
                .onSubmit(sendInput)
                .onChange(of: input) { _, v in if v.count > 4000 { input = String(v.prefix(4000)) } }
                .padding(.horizontal, 18)
                .frame(height: 52)
                .background(.white, in: Capsule())
                .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                .accessibilityLabel("Message \(model.herName)")
            Button(action: sendInput) {
                Image(systemName: "arrow.right").font(.system(size: 19, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 52, height: 52)
                    .background(Light.purple, in: Circle())
                    .shadow(color: Light.purple.opacity(canSend ? 0.35 : 0), radius: 8, y: 6)
                    .opacity(canSend ? 1 : 0.4)
            }
            .buttonStyle(PressStyle(scale: 0.94))
            .disabled(!canSend)
            .accessibilityLabel("Send")
        }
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

/// A white round header button in the light style.
struct LightCircleButton: View {
    let systemName: String
    var tint: Color = Light.ink
    var label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: 44, height: 44)
                .background(.white, in: Circle())
                .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
        }
        .buttonStyle(PressStyle(scale: 0.94))
        .accessibilityLabel(label)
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
