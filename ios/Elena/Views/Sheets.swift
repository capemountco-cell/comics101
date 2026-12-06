import SwiftUI
import WebKit

// MARK: Memories

struct MemoriesSheet: View {
    @Environment(AppModel.self) private var model
    let onBackUp: () -> Void
    let onRestore: () -> Void
    let onDelete: () -> Void

    var body: some View {
        let items = model.memoriesAboutUser
        VStack(alignment: .leading, spacing: 14) {
            Text("\(items.count) \(items.count == 1 ? "THING" : "THINGS")")
                .font(.system(size: 11, weight: .medium)).tracking(2.75).foregroundStyle(.white.opacity(0.5))
            Text("What \(model.herName) remembers about you").font(.system(size: 24, weight: .semibold)).padding(.trailing, 40)
            Text("She picks these up from your chats. Everything stays only on this device\(model.loggedIn ? ", locked with your pattern" : "").")
                .font(.system(size: 14)).foregroundStyle(.white.opacity(0.65))
            if items.isEmpty {
                Text("Nothing yet. Keep talking.").font(.system(size: 15)).foregroundStyle(.white.opacity(0.5)).padding(.vertical, 8)
            }
            ForEach(items) { m in
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(m.kind.uppercased()).font(.system(size: 11, weight: .medium)).tracking(1.65).foregroundStyle(.white.opacity(0.5))
                        Text(m.content).font(.system(size: 15))
                    }
                    Spacer(minLength: 0)
                    Button { model.forget(m) } label: {
                        Image(systemName: "trash").font(.system(size: 15)).foregroundStyle(Color(hex: 0xFECACA))
                            .frame(width: 44, height: 44)
                            .background(Color.red.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.red.opacity(0.25)))
                    }
                    .accessibilityLabel("Forget this")
                }
                .padding(14)
                .background(Theme.card, in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).stroke(Theme.border))
            }
            HStack(spacing: 10) {
                SecondaryButton(title: "Back up", icon: "square.and.arrow.down", height: 48, action: onBackUp)
                SecondaryButton(title: "Restore", icon: "square.and.arrow.up", height: 48, action: onRestore)
            }
            Button("Delete this chat", action: onDelete)
                .font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.errorText)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
    }
}

// MARK: Personal photo & voice note

struct PersonalSheet: View {
    @Environment(AppModel.self) private var model
    let onClose: () -> Void
    @State private var tier = "quick"
    @State private var name = ""
    @State private var scene = PersonalScene.all[0]
    @State private var custom = ""
    @State private var message = ""
    @State private var error: String?

    private var cost: Int { tier == "full" ? model.wallet.prices.personalFull : model.wallet.prices.personalQuick }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text("A personal photo from \(model.herName)").font(.system(size: 22, weight: .semibold)).padding(.trailing, 44)
                Text("She holds up a handwritten note with your name, in the scene you pick.")
                    .font(.system(size: 14)).foregroundStyle(.white.opacity(0.65))
            }
            HStack(spacing: 10) {
                tierCard("quick", icon: "pencil.line", detail: "A photo of her holding a handwritten note with your name", cost: model.wallet.prices.personalQuick)
                tierCard("full", icon: "mic", detail: "The photo plus a voice note: she says your name and your message", cost: model.wallet.prices.personalFull)
            }
            field("NAME ON HER NOTE") {
                TextField("Your name", text: $name).textContentType(.givenName)
                    .onChange(of: name) { _, v in if v.count > 20 { name = String(v.prefix(20)) } }
                    .inputStyle()
            }
            field("SCENE") {
                FlowLayout(spacing: 8) {
                    ForEach(PersonalScene.all) { s in
                        Button { scene = s } label: {
                            Text("\(s.emoji) \(s.label)").font(.system(size: 14, weight: .medium))
                                .foregroundStyle(scene == s ? .black : .white)
                                .padding(.horizontal, 14).frame(height: 40)
                                .background(scene == s ? Color.white : Theme.card, in: Capsule())
                                .overlay(Capsule().stroke(scene == s ? .clear : Theme.chipBorder))
                        }
                        .buttonStyle(PressStyle())
                    }
                }
                if scene.id == "custom" {
                    TextField("e.g. a ski lodge by the fire, snowy window behind her", text: $custom)
                        .onChange(of: custom) { _, v in if v.count > 160 { custom = String(v.prefix(160)) } }
                        .inputStyle()
                }
            }
            if tier == "full" {
                field("WHAT SHOULD SHE SAY?") {
                    TextField("e.g. Happy birthday, wish I was there to celebrate with you", text: $message, axis: .vertical)
                        .lineLimit(2...4)
                        .onChange(of: message) { _, v in if v.count > 160 { message = String(v.prefix(160)) } }
                        .inputStyle()
                    Text("She says your name and puts your message in her own words.")
                        .font(.system(size: 12)).foregroundStyle(.white.opacity(0.5))
                }
            }
            if let error { Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText) }
            PrimaryButton(title: model.ordering ? "She's on it…" : "Order for \(cost) coins", enabled: !model.ordering, action: order)
            if model.wallet.enabled {
                Text("You have \(model.wallet.balance) coins · 18+ only · your coins come back if it doesn't work out")
                    .font(.system(size: 12)).foregroundStyle(.white.opacity(0.5)).frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
            }
        }
        .onAppear { if name.isEmpty { name = model.userName ?? "" } }
    }

    private func tierCard(_ id: String, icon: String, detail: String, cost: Int) -> some View {
        Button { tier = id } label: {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: icon).font(.system(size: 18))
                Text(detail).font(.system(size: 13)).foregroundStyle(.white.opacity(0.8)).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Text("\(cost) coins").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.gold)
            }
            .foregroundStyle(.white)
            .padding(14)
            .frame(maxWidth: .infinity, minHeight: 150, alignment: .topLeading)
            .background(tier == id ? Color.white.opacity(0.1) : Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(tier == id ? .white.opacity(0.7) : Theme.border))
        }
        .buttonStyle(PressStyle())
    }

    private func field<C: View>(_ label: String, @ViewBuilder content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(.system(size: 11, weight: .medium)).tracking(2.2).foregroundStyle(.white.opacity(0.5))
            content()
        }
    }

    private func order() {
        guard let clean = Companion.cleanNoteName(name) else {
            error = "Enter the name for her note (letters only)."
            return
        }
        let customScene = custom.trimmingCharacters(in: .whitespacesAndNewlines)
        if scene.id == "custom" && customScene.isEmpty {
            error = "Describe your scene."
            return
        }
        error = nil
        let msg = tier == "full" ? message.trimmingCharacters(in: .whitespacesAndNewlines) : ""
        onClose()
        Task {
            await model.order(tier: tier, name: clean, scene: scene, customScene: scene.id == "custom" ? customScene : "", message: msg)
        }
    }
}

extension View {
    func inputStyle() -> some View {
        self.font(.system(size: 16))
            .padding(.horizontal, 14).padding(.vertical, 12)
            .background(Color.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
    }
}

/// Wraps chips onto new lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, maxX: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { x = 0; y += row + spacing; row = 0 }
            x += size.width + spacing
            maxX = max(maxX, x - spacing)
            row = max(row, size.height)
        }
        return CGSize(width: min(maxX, width), height: y + row)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { x = bounds.minX; y += row + spacing; row = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            row = max(row, size.height)
        }
    }
}

// MARK: Wallet

struct WalletSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let prompt: WalletPrompt
    @State private var busy: String?
    @State private var error: String?

    var body: some View {
        SizedSheet {
            GlassSheet(onClose: { dismiss() }) {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 14) {
                        CoinBadge()
                        Text(prompt.reason == .browse ? "Your wallet" : "Get more coins").font(.system(size: 22, weight: .semibold))
                    }
                    .padding(.trailing, 44)
                    Text(subtitle).font(.system(size: 14)).foregroundStyle(.white.opacity(0.7))
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Your balance").font(.system(size: 13)).foregroundStyle(.white.opacity(0.6))
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text("\(model.wallet.balance)").font(.system(size: 36, weight: .semibold))
                            Text("coins").font(Theme.mono(12)).foregroundStyle(.white.opacity(0.6))
                        }
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
                    if model.wallet.payments {
                        ForEach(model.wallet.packs) { pack in packRow(pack) }
                    } else {
                        Text("Buying coins isn't available yet. Check back soon.").font(.system(size: 14)).foregroundStyle(.white.opacity(0.6))
                    }
                    if let error { Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText) }
                    Text("Secure checkout by Stripe. Coins never expire.").font(.system(size: 12)).foregroundStyle(.white.opacity(0.5))
                        .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private var subtitle: String {
        let w = model.wallet, name = model.herName
        switch prompt.reason {
        case .photo: return "You need \(prompt.cost ?? w.prices.photo) coins for \(name)'s photo. It'll send as soon as you top up."
        case .voicemailMore: return "Top up and \(name) will leave you 2 more voicemails."
        case .voicemail: return "Listening to \(name)'s voicemail costs \(prompt.cost ?? w.prices.voicemail) coins. Top up, then tap it again."
        case .personal: return "Your personal \(name) photo costs \(prompt.cost ?? w.prices.personalQuick) coins. Top up, then tap Order again."
        case .look: return "Creating her new look costs \(prompt.cost ?? w.prices.look) coins."
        case .message: return "You've used today's \(w.freeMessagesPerDay) free messages. Each message after that is \(w.prices.message) coin."
        case .browse: return "Coins pay for her photos (\(w.prices.photo) each), new looks (\(w.prices.look)) and messages after your \(w.freeMessagesPerDay) free ones each day."
        }
    }

    private func packRow(_ pack: CoinPack) -> some View {
        Button {
            busy = pack.id
            error = nil
            Task {
                error = await model.buy(pack)
                busy = nil
            }
        } label: {
            HStack(spacing: 12) {
                CoinBadge(size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(pack.name).font(.system(size: 15, weight: .semibold))
                        if let badge = pack.badge {
                            Label(badge, systemImage: "sparkles").font(Theme.mono(10)).foregroundStyle(Theme.green)
                        }
                    }
                    Text("\(pack.coins) coins").font(.system(size: 13)).foregroundStyle(.white.opacity(0.6))
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(busy == pack.id ? "…" : pack.price).font(.system(size: 15, weight: .semibold))
                    Text("one-time").font(.system(size: 11)).foregroundStyle(.white.opacity(0.5))
                }
            }
            .foregroundStyle(.white)
            .padding(12)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
        }
        .buttonStyle(PressStyle())
        .disabled(busy != nil)
    }
}

/// Stripe's hosted checkout in a sheet. When Stripe sends the buyer back to the web app
/// (`…/?paid=cs_…` or the cancel URL), the sheet closes and the app credits the coins.
struct CheckoutView: UIViewRepresentable {
    let url: URL
    let onReturn: (URL) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onReturn: onReturn) }

    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView()
        web.navigationDelegate = context.coordinator
        web.load(URLRequest(url: url))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let onReturn: (URL) -> Void
        init(onReturn: @escaping (URL) -> Void) { self.onReturn = onReturn }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let u = action.request.url, u.absoluteString.hasPrefix(Config.webOrigin) {
                decisionHandler(.cancel)
                onReturn(u)
                return
            }
            decisionHandler(.allow)
        }
    }
}

// MARK: Contact photo

struct ContactPhotoSheet: View {
    @Environment(AppModel.self) private var model
    let onClose: () -> Void
    @State private var picked: String?

    var body: some View {
        let photos = model.photos.reversed().compactMap(\.photoId)
        VStack(alignment: .leading, spacing: 14) {
            Text("Her contact photo").font(.system(size: 22, weight: .semibold)).padding(.trailing, 44)
            Text("Pick any photo \(model.herName) has sent you").font(.system(size: 14)).foregroundStyle(.white.opacity(0.65))
            if photos.isEmpty {
                Text("No photos yet. Ask her for one, then come back here.").font(.system(size: 15)).foregroundStyle(.white.opacity(0.5))
            } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                    ForEach(photos, id: \.self) { id in
                        Button { picked = id } label: {
                            Color(hex: 0x2A2420).aspectRatio(3 / 4, contentMode: .fit)
                                .overlay { if let img = model.image(id) { Image(uiImage: img).resizable().scaledToFill() } }
                                .clipShape(RoundedRectangle(cornerRadius: 16))
                                .overlay(RoundedRectangle(cornerRadius: 16).stroke(selected == id ? .white : .clear, lineWidth: 3))
                                .overlay(alignment: .topTrailing) {
                                    if selected == id {
                                        Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(.black)
                                            .frame(width: 24, height: 24).background(.white, in: Circle()).padding(6)
                                    }
                                }
                        }
                        .buttonStyle(PressStyle())
                    }
                }
            }
            PrimaryButton(title: "Set as contact photo", enabled: picked != nil && picked != model.contents.contactPhoto) {
                model.setContactPhoto(picked)
                onClose()
            }
            if model.contents.contactPhoto != nil {
                SecondaryButton(title: "Use her default picture") {
                    model.setContactPhoto(nil)
                    onClose()
                }
            }
        }
    }

    private var selected: String? { picked ?? model.contents.contactPhoto }
}
