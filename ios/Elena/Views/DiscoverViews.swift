import AVFoundation
import SwiftUI

/// The light, playful look of Discover and its tabs (the web's /discover, /chats, /calls, /likes).
enum Light {
    static let bg = Color(hex: 0xEEEDF6)
    static let ink = Color(hex: 0x111111)
    static let sub = Color(hex: 0x5B5670)
    static let faint = Color(hex: 0xB9B6C6)
    static let purple = Color(hex: 0x7B2FF2)
    static let pink = Color(hex: 0xE556B4)
    static let blue = Color(hex: 0x2F8CF0)
    static let green = Color(hex: 0x3DDC84)
    static let red = Color(hex: 0xFF4D6D)
    static let coin = Color(hex: 0x4F7A0B)
    static let placeholder = Color(hex: 0x8E86B5)
}

enum MainTab: Hashable { case discover, chats, calls, likes, me }

/// Discover · Chats · Calls · Likes · Me, with the tab bar at the bottom.
struct MainTabs: View {
    @Environment(AppModel.self) private var model
    @Binding var tab: MainTab
    let onOpenChat: () -> Void
    @State private var openFilters = false

    var body: some View {
        VStack(spacing: 0) {
            Group {
                switch tab {
                case .discover: DiscoverView(onOpenChat: onOpenChat, onChats: { tab = .chats }, onMe: { tab = .me }, openFilters: $openFilters)
                case .chats: ChatListView(mode: .chats, onOpenChat: onOpenChat, onDiscover: { tab = .discover })
                case .calls: ChatListView(mode: .calls, onOpenChat: onOpenChat, onDiscover: { tab = .discover })
                case .likes: ChatListView(mode: .likes, onOpenChat: onOpenChat, onDiscover: { tab = .discover })
                case .me:
                    NavigationStack { SettingsView(onDiscoverFilters: { openFilters = true; tab = .discover }) }
                        .environment(\.colorScheme, .light)
                }
            }
            .frame(maxHeight: .infinity)
            TabBar(tab: $tab)
        }
        .background(Light.bg)
        .task { if !model.ready { await model.start() } }
    }
}

struct TabBar: View {
    @Binding var tab: MainTab

    var body: some View {
        HStack {
            item(.calls, "phone.fill", "Calls and voicemails")
            item(.discover, "person.fill", "Discover")
            item(.chats, "bubble.left.fill", "Chats")
            item(.likes, "heart.fill", "Likes")
            item(.me, "slider.horizontal.3", "Customize her")
        }
        .padding(.horizontal, 8)
        .padding(.top, 10)
        .padding(.bottom, 0)
        .background(Light.bg)
    }

    private func item(_ t: MainTab, _ icon: String, _ label: String) -> some View {
        Button { tab = t } label: {
            Image(systemName: icon).font(.system(size: 26, weight: .bold))
                .foregroundStyle(tab == t ? Light.ink : Light.faint)
                .frame(maxWidth: .infinity, minHeight: 48)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(tab == t ? .isSelected : [])
    }
}

struct CoinChip: View {
    let balance: Int
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(Color(hex: 0x7CB518)).frame(width: 16, height: 16)
                .overlay(Circle().stroke(.white, lineWidth: 1.6).frame(width: 7, height: 7))
            Text("\(balance)").font(.system(size: 14, weight: .heavy)).foregroundStyle(Light.coin)
        }
        .padding(.horizontal, 14).frame(height: 40)
        .background(.white, in: Capsule())
        .shadow(color: .black.opacity(0.06), radius: 4, y: 2)
        .accessibilityLabel("Coins: \(balance)")
    }
}

/// Plays her hello voice notes, one at a time.
@Observable
final class HelloPlayer: NSObject, AVAudioPlayerDelegate {
    var playing: String?
    private var player: AVAudioPlayer?

    func play(_ data: Data, id: String) {
        stop()
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        guard let p = try? AVAudioPlayer(data: data) else { return }
        p.delegate = self
        player = p
        playing = id
        p.play()
    }

    func stop() {
        player?.stop()
        player = nil
        playing = nil
    }

    /// How far the note has played (0-1); read inside a TimelineView while it plays.
    var fraction: Double {
        guard let p = player, p.duration > 0 else { return 0 }
        return min(1, p.currentTime / p.duration)
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in self.playing = nil }
    }
}

// MARK: Discover

struct DiscoverView: View {
    @Environment(AppModel.self) private var model
    let onOpenChat: () -> Void
    let onChats: () -> Void
    let onMe: () -> Void
    @Binding var openFilters: Bool

    @State private var cards: [Card] = []
    @State private var filters: [PersonaKey: String] = [:]
    @State private var history: [String] = []
    @State private var error: String?
    @State private var profile: String?
    @State private var match: Card?
    @State private var filtersOpen = false
    @State private var drag: CGFloat = 0
    @State private var inFlight: Set<String> = []
    @State private var failed: Set<String> = []
    @Environment(\.scenePhase) private var scenePhase
    @State private var helloLoading: String?
    @State private var player = HelloPlayer()
    @State private var mainImage: UIImage?
    @State private var mainRefs: [String] = []

    private let store = DeckStore()
    private var top: Card? { cards.first { $0.status == .new } }

    var body: some View {
        VStack(spacing: 0) {
            header
            if let error {
                Button { self.error = nil } label: {
                    Text("\(error) · dismiss").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color(hex: 0xB4236F))
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.white, in: RoundedRectangle(cornerRadius: 16))
                }
                .buttonStyle(.plain).padding(.horizontal, 12).padding(.bottom, 8)
            }
            ZStack {
                if let top {
                    cardView(top)
                        .offset(x: drag)
                        .rotationEffect(.degrees(Double(drag / 18)))
                        .gesture(
                            DragGesture()
                                .onChanged { drag = $0.translation.width }
                                .onEnded { v in
                                    if v.translation.width > 110 { decide(top, .liked) }
                                    else if v.translation.width < -110 { decide(top, .passed) }
                                    else { withAnimation(.spring) { drag = 0 } }
                                })
                } else {
                    done
                }
            }
            .padding(.horizontal, 12)
            .padding(.bottom, 14)
        }
        .background(Light.bg)
        .task { load() }
        .onAppear { if openFilters { openFilters = false; filtersOpen = true } }
        .onChange(of: openFilters) { _, on in if on { openFilters = false; filtersOpen = true } }
        .onChange(of: cards) { _, _ in prefetch() }
        // A message shows for 2 seconds, then goes.
        .task(id: error) {
            guard error != nil else { return }
            try? await Task.sleep(for: .seconds(2))
            if !Task.isCancelled { error = nil }
        }
        // Back from the lock screen or another app: photos that dropped meanwhile try again.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, !failed.isEmpty { failed.removeAll(); prefetch() }
        }
        .fullScreenCover(item: Binding(get: { profile.map(IdentifiedString.init) }, set: { profile = $0?.value })) { item in
            if let c = cards.first(where: { $0.id == item.value }) {
                ProfileView(card: c, store: store, image: image(c), mainRefs: mainRefs, player: player,
                            helloLoading: helloLoading == c.id,
                            onPlay: { Task { await playHello(c) } },
                            onClose: { profile = nil },
                            onDecide: { status in
                                let now = cards.first { $0.id == c.id } ?? c
                                if now.status == .new { decide(now, status) } else if status == .liked { profile = nil; Task { await chat(now) } } else { profile = nil }
                            },
                            onPhoto: { kind in updateCard(c.id) { if !$0.photos.contains(kind) { $0.photos.append(kind) } } },
                            onError: { error = $0 })
            }
        }
        .fullScreenCover(item: $match) { c in
            MatchView(card: c, image: image(c), onChat: { match = nil; Task { await chat(c) } }, onKeep: { match = nil })
        }
        .sheet(isPresented: $filtersOpen) {
            FiltersView(initial: filters) { f in filtersOpen = false; deal(f) }
        }
    }

    private var header: some View {
        HStack(spacing: 12) {
            circle("arrow.uturn.backward", tint: Color(hex: 0xF2A93B), label: "Undo last swipe") { undo() }
                .opacity(history.isEmpty ? 0.4 : 1).disabled(history.isEmpty)
            Text(top == nil ? "Dealing new faces…" : "Discover")
                .font(.system(size: 13, weight: .bold)).foregroundStyle(Light.sub).frame(maxWidth: .infinity)
            circle("person.fill", tint: Light.ink, label: "Your profile and coins") { onMe() }
        }
        .padding(.horizontal, 16).padding(.top, 2).padding(.bottom, 16)
    }

    private func circle(_ icon: String, tint: Color, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 20, weight: .bold)).foregroundStyle(tint)
                .frame(width: 48, height: 48).background(.white, in: Circle())
                .shadow(color: .black.opacity(0.06), radius: 4, y: 2)
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }

    private func cardView(_ c: Card) -> some View {
        let (tag, vibe) = Discover.tags(c.persona)
        return ZStack {
            Light.placeholder
            if let img = image(c) {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                VStack(spacing: 10) {
                    Text(String(c.persona.name.prefix(1))).font(.system(size: 120, weight: .heavy)).foregroundStyle(.white.opacity(0.35))
                    if failed.contains(c.id) {
                        Button("Try her photo again") { failed.remove(c.id); prefetch() }
                            .font(.system(size: 14, weight: .heavy)).foregroundStyle(Light.purple)
                            .padding(.horizontal, 20).frame(height: 44).background(.white, in: Capsule())
                    } else {
                        Text("SHE'S GETTING READY…").font(.system(size: 12, weight: .bold)).foregroundStyle(.white.opacity(0.85))
                    }
                }
            }
            VStack(spacing: 0) {
                LinearGradient(colors: [.black.opacity(0.45), .clear], startPoint: .top, endPoint: .bottom).frame(height: 190)
                Spacer()
                LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .top, endPoint: .bottom).frame(height: 230)
            }
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    ForEach(0..<4) { i in Capsule().fill(.white.opacity(i == 0 ? 1 : 0.45)).frame(height: 4) }
                }
                Button { profile = c.id } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        // Small and soft: the photo comes first.
                        Text("\(c.persona.name), \(c.persona.age)").font(.system(size: 24, weight: .bold)).foregroundStyle(.white.opacity(0.85))
                        TagLine(tag: tag, vibe: vibe)
                    }
                }
                .buttonStyle(.plain).padding(.top, 10)
                Spacer()
                HStack(spacing: 20) {
                    round("xmark", Light.red, .white, "Not her look") { decide(c, .passed) }
                    VoiceButton(player: player, id: c.id, loading: helloLoading == c.id, unheard: !c.hasHello) {
                        Task { await playHello(c) }
                    }
                    round("heart.fill", Light.green, .white, "Like her") { decide(c, .liked) }
                }
                .frame(maxWidth: .infinity)
            }
            .padding(.horizontal, 18).padding(.top, 14).padding(.bottom, 34)
            if drag > 30 { stamp("LIKE", Light.green, -12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.top, 100).padding(.leading, 24) }
            if drag < -30 { stamp("NOPE", Light.red, 12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing).padding(.top, 100).padding(.trailing, 24) }
        }
        .contentShape(Rectangle())
        .onTapGesture { profile = c.id }
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: Color(hex: 0x28145A).opacity(0.18), radius: 15, y: 10)
    }

    private func stamp(_ t: String, _ c: Color, _ deg: Double) -> some View {
        Text(t).font(.system(size: 30, weight: .heavy)).foregroundStyle(c)
            .padding(.horizontal, 12).padding(.vertical, 4)
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(c, lineWidth: 4)).rotationEffect(.degrees(deg))
    }

    private func round(_ icon: String, _ fg: Color, _ bg: Color, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            // The same size as the header's buttons.
            Image(systemName: icon).font(.system(size: 20, weight: .heavy)).foregroundStyle(fg)
                .frame(width: 48, height: 48).background(bg, in: Circle())
                .shadow(color: .black.opacity(0.16), radius: 6, y: 4)
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }

    private var done: some View {
        VStack(spacing: 16) {
            Text("💜").font(.system(size: 48))
            Text("That's everyone").font(.system(size: 24, weight: .heavy)).foregroundStyle(Light.ink)
            Text("Chat with your matches, or deal 11 new faces.").font(.system(size: 14)).foregroundStyle(Light.sub)
            Button("Deal new faces") { deal(filters) }.buttonStyle(PillButton(bg: Light.purple, fg: .white))
            Button("Go to chats") { onChats() }.buttonStyle(PillButton(bg: Light.bg, fg: Light.ink))
        }
        .padding(32).frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    // MARK: Logic

    private func image(_ c: Card) -> UIImage? {
        c.isMain ? mainImage : (c.hasPortrait ? store.image(c.id, "portrait") : nil)
    }

    private func load() {
        var meta = store.loadMeta()
        var all = store.loadCards()
        if meta == nil || all.filter({ !$0.isMain && $0.id.hasPrefix(String(meta!.seed, radix: 36) + "-") }).count < Discover.batchSize {
            let fresh = store.newDeck(filters: [:])
            meta = fresh.0
            all = fresh.1
        }
        guard let meta else { return }
        let prefix = String(meta.seed, radix: 36) + "-"
        filters = Dictionary(uniqueKeysWithValues: meta.filters.compactMap { k, v in PersonaKey(rawValue: k).map { ($0, v) } })
        // Card 1: the main chat's woman as you've customized her.
        let device = model.vault.flatMap { $0.isMatch ? nil : $0.contents } ?? (try? Vault.openDevice().contents)
        let custom = device?.customization
        let persona = custom?.persona ?? .default
        mainRefs = custom?.portraits ?? []
        mainImage = custom?.portraits.first.flatMap { Data(base64Encoded: $0) }.flatMap(UIImage.init(data:)) ?? UIImage(named: "ref-3")
        var main = all.first { $0.isMain && $0.persona == persona } ?? Card(id: Card.mainId, order: 1, persona: persona, voice: custom?.voice ?? "")
        main.status = meta.main
        main.blurb = Companion.tagline
        main.hasPortrait = true
        cards = [main] + all.filter { $0.id.hasPrefix(prefix) }.sorted { $0.order < $1.order }
        history = []
        prefetch()
    }

    private func save() {
        let others = store.loadCards().filter { c in c.status == .liked && !cards.contains { $0.id == c.id } }
        store.saveCards(others + cards)
        if var m = store.loadMeta(), let main = cards.first(where: \.isMain) {
            m.main = main.status
            store.saveMeta(m)
        }
    }

    private func updateCard(_ id: String, _ change: (inout Card) -> Void) {
        guard let i = cards.firstIndex(where: { $0.id == id }) else { return }
        change(&cards[i])
        save()
    }

    private func prefetch() {
        // Discover never runs out: deal the next faces before the last ones are reached.
        if cards.filter({ $0.status == .new }).count < Discover.dealMoreAt {
            let gone = store.prunePassed(cards)
            cards = cards.filter { !gone.contains($0.id) } + store.dealMore(cards)
            history.removeAll { gone.contains($0) }
            save()
        }
        let due = cards.filter { $0.status == .new && !$0.hasPortrait && !inFlight.contains($0.id) && !failed.contains($0.id) }.prefix(3)
        let api = DiscoverAPI(api: model.api, walletId: model.wallet.walletId ?? WalletInfo.storedId)
        for c in due {
            inFlight.insert(c.id)
            Task {
                do {
                    // One quiet retry before showing "Try her photo again".
                    let r: (portrait: Data, sig: String, blurb: String)
                    do { r = try await api.card(c.persona) } catch {
                        try? await Task.sleep(for: .seconds(2.5))
                        r = try await api.card(c.persona)
                    }
                    store.put(r.portrait, c.id, "portrait")
                    updateCard(c.id) { $0.hasPortrait = true; $0.sig = r.sig; $0.blurb = r.blurb }
                } catch {
                    self.error = Self.friendly(error)
                    failed.insert(c.id)
                }
                inFlight.remove(c.id)
            }
        }
    }

    /// A dropped connection reads as words for people, not the system's error text.
    static func friendly(_ error: Error) -> String {
        if error is URLError || (error as NSError).domain == NSURLErrorDomain {
            return "The connection dropped. Trying again…"
        }
        return error.localizedDescription
    }

    private func decide(_ c: Card, _ status: Card.Status) {
        if status == .liked, !c.isMain, !c.hasPortrait {
            withAnimation(.spring) { drag = 0 }
            error = "\(c.persona.name)'s photo is still coming. Give it a moment."
            return
        }
        player.stop()
        withAnimation(.easeOut(duration: 0.2)) { drag = 0 }
        updateCard(c.id) { $0.status = status; $0.decidedAt = Clock.ms() }
        history.append(c.id)
        profile = nil
        if status == .liked { match = cards.first { $0.id == c.id } }
    }

    private func undo() {
        guard let id = history.popLast() else { return }
        updateCard(id) { $0.status = .new }
    }

    private func deal(_ f: [PersonaKey: String]) {
        player.stop()
        _ = store.newDeck(filters: f)
        load()
    }

    private func playHello(_ c: Card) async {
        if player.playing == c.id { player.stop(); return }
        if let data = store.data(c.id, "hello"), c.hasHello { player.play(data, id: c.id); return }
        helloLoading = c.id
        defer { helloLoading = nil }
        do {
            let r = try await DiscoverAPI(api: model.api, walletId: model.wallet.walletId ?? WalletInfo.storedId)
                .hello(c.persona, voice: c.voice.isEmpty ? nil : c.voice)
            store.put(r.audio, c.id, "hello")
            updateCard(c.id) { $0.hasHello = true; $0.helloTranscript = r.transcript }
            player.play(r.audio, id: c.id)
        } catch {
            self.error = Self.friendly(error)
        }
    }

    private func chat(_ c: Card) async {
        player.stop()
        if c.isMain {
            await model.switchChat(AppModel.mainChat)
        } else {
            await model.switchChat(c.id, card: c, portrait: store.data(c.id, "portrait"))
        }
        onOpenChat()
    }
}

struct PillButton: ButtonStyle {
    let bg: Color
    let fg: Color
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size: 15, weight: .heavy)).foregroundStyle(fg)
            .padding(.horizontal, 24).frame(height: 48).background(bg, in: Capsule())
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

/// Her location under her name: one quiet line of small capitals. Ethnicity stays a filter only
/// and is never shown.
struct TagLine: View {
    let tag: String
    let vibe: String
    var body: some View {
        Text(vibe.uppercased())
            .font(.system(size: 10.5, weight: .bold)).tracking(1.1).foregroundStyle(.white.opacity(0.8))
    }
}

/// Her 10-second voice note as one round play button: a soft pulse until you've heard it, a
/// spinner while it loads, then pause with a ring that fills as it plays.
struct VoiceButton: View {
    let player: HelloPlayer
    let id: String
    let loading: Bool
    let unheard: Bool
    var small = false
    let action: () -> Void

    @State private var pulse = false

    var body: some View {
        let playing = player.playing == id
        let outer: CGFloat = small ? 60 : 68
        let inner: CGFloat = small ? 50 : 58
        let ring: Color = small ? Light.purple : .white
        ZStack {
            if unheard && !playing && !loading {
                Circle().fill(Light.purple.opacity(0.45))
                    .scaleEffect(pulse ? 1.25 : 0.9).opacity(pulse ? 0 : 1)
                    .animation(.easeOut(duration: 1.8).repeatForever(autoreverses: false), value: pulse)
                    .onAppear { pulse = true }
            }
            if playing || loading {
                Circle().stroke(ring.opacity(0.3), lineWidth: 4).padding(2)
            }
            if playing {
                TimelineView(.periodic(from: .now, by: 0.1)) { _ in
                    Circle().trim(from: 0, to: player.fraction)
                        .stroke(ring, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                        .rotationEffect(.degrees(-90)).padding(2)
                        .animation(.linear(duration: 0.1), value: player.fraction)
                }
            }
            Button(action: action) {
                ZStack {
                    Circle().fill(Light.purple)
                    if loading { ProgressView().tint(.white) }
                    else {
                        Image(systemName: playing ? "pause.fill" : "play.fill")
                            .font(.system(size: small ? 20 : 22, weight: .bold)).foregroundStyle(.white)
                            .offset(x: playing ? 0 : (small ? 2 : 3))
                    }
                }
                .frame(width: inner, height: inner)
                .shadow(color: Light.purple.opacity(0.45), radius: 11, y: 8)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(playing ? "Pause her voice note" : "Play her voice note")
        }
        .frame(width: outer, height: outer)
    }
}

/// Her 10-second voice note on her profile, like a voice message: play button, a waveform that
/// fills as it plays, the time left, and a "New" tag until you've heard it.
struct VoiceCard: View {
    let player: HelloPlayer
    let id: String
    let loading: Bool
    let unheard: Bool
    let action: () -> Void

    private static let wave: [CGFloat] = [6, 10, 15, 9, 18, 13, 20, 11, 7, 14, 19, 10, 16, 8, 12, 18, 9, 15, 20, 12, 7, 13, 17, 10, 6, 11]

    var body: some View {
        let playing = player.playing == id
        HStack(spacing: 12) {
            Button(action: action) {
                ZStack {
                    Circle().fill(Light.purple)
                    if loading { ProgressView().tint(.white) }
                    else {
                        Image(systemName: playing ? "pause.fill" : "play.fill")
                            .font(.system(size: 19, weight: .bold)).foregroundStyle(.white)
                            .offset(x: playing ? 0 : 2)
                    }
                }
                .frame(width: 52, height: 52)
                .shadow(color: Light.purple.opacity(0.35), radius: 6, y: 4)
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(playing ? "Pause her voice note" : "Play her voice note")
            TimelineView(.periodic(from: .now, by: 0.1)) { _ in
                let done = playing ? player.fraction : 0
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 8) {
                            Text("Hear her say hi").font(.system(size: 15, weight: .heavy)).foregroundStyle(Light.ink)
                            if unheard && !playing {
                                Text("New").font(.system(size: 11, weight: .heavy)).foregroundStyle(Light.purple)
                                    .padding(.horizontal, 8).padding(.vertical, 2).background(Color(hex: 0xF3EEFF), in: Capsule())
                            }
                        }
                        HStack(spacing: 3) {
                            ForEach(Self.wave.indices, id: \.self) { i in
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(playing && Double(i) / Double(Self.wave.count) < done ? Light.purple : Color(hex: 0xD9D4EA))
                                    .frame(width: 3, height: Self.wave[i])
                            }
                        }
                        .frame(height: 22)
                        .accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(String(format: "0:%02d", playing ? max(0, Int((10 * (1 - done)).rounded(.up))) : 10))
                        .font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(Light.sub)
                }
            }
        }
        .padding(.leading, 12).padding(.trailing, 16).padding(.vertical, 12)
        .background(.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
    }
}

// MARK: Profile

struct ProfileView: View {
    @Environment(AppModel.self) private var model
    let card: Card
    let store: DeckStore
    let image: UIImage?
    let mainRefs: [String]
    let player: HelloPlayer
    let helloLoading: Bool
    let onPlay: () -> Void
    let onClose: () -> Void
    let onDecide: (Card.Status) -> Void
    let onPhoto: (String) -> Void
    let onError: (String) -> Void

    @State private var loading: Set<String> = []
    @State private var photos: [String: UIImage] = [:]

    var body: some View {
        let (tag, vibe) = Discover.tags(card.persona)
        ZStack(alignment: .bottom) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ZStack(alignment: .bottomLeading) {
                        Color(hex: 0xC9C4DE)
                        if let image { Image(uiImage: image).resizable().scaledToFill() }
                        LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .center, endPoint: .bottom)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(card.persona.name), \(card.persona.age)").font(.system(size: 24, weight: .bold)).foregroundStyle(.white.opacity(0.85))
                            TagLine(tag: tag, vibe: vibe)
                        }
                        .padding(20)
                    }
                    .frame(height: 440).clipped()
                    VStack(alignment: .leading, spacing: 16) {
                        Text(card.blurb ?? "…").font(.system(size: 15, weight: .semibold)).foregroundStyle(Light.ink)
                            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                            .background(.white, in: RoundedRectangle(cornerRadius: 20))
                        VoiceCard(player: player, id: card.id, loading: helloLoading, unheard: !card.hasHello, action: onPlay)
                        Text("Her photos").font(.system(size: 17, weight: .heavy)).foregroundStyle(Light.ink)
                            .padding(.top, 4)
                        ForEach(Discover.photoKinds, id: \.self) { kind in
                            ZStack(alignment: .topLeading) {
                                Color(hex: 0xD9D5EA)
                                if let img = photos[kind] {
                                    Image(uiImage: img).resizable().scaledToFill()
                                } else {
                                    VStack(spacing: 8) {
                                        if loading.contains(kind) { ProgressView().tint(Light.purple) }
                                        Text(loading.contains(kind) ? "Taking her photo…" : "Photo coming up").font(.system(size: 14, weight: .bold)).foregroundStyle(Light.sub)
                                    }
                                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                                }
                            }
                            .aspectRatio(4 / 5, contentMode: .fit)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .accessibilityLabel("\(card.persona.name): \(Discover.photoLabels[kind] ?? kind)")
                        }
                    }
                    .padding(.horizontal, 16).padding(.bottom, 140)
                }
            }
            .ignoresSafeArea(edges: .top)
            HStack(spacing: 20) {
                if card.status == .new {
                    bigButton("xmark", Light.red, "Not her look") { onDecide(.passed) }
                    bigButton("heart.fill", Light.green, "Like her") { onDecide(.liked) }
                } else {
                    Button("Message \(card.persona.name)") { onDecide(.liked) }.buttonStyle(PillButton(bg: Light.purple, fg: .white))
                }
            }
            .padding(.top, 24).frame(maxWidth: .infinity)
            .background(LinearGradient(colors: [Light.bg.opacity(0), Light.bg, Light.bg], startPoint: .top, endPoint: .bottom))
        }
        .background(Light.bg)
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) {
                Image(systemName: "chevron.down").font(.system(size: 18, weight: .bold)).foregroundStyle(Light.ink)
                    .frame(width: 44, height: 44).background(.white.opacity(0.9), in: Circle())
            }
            .padding(16).accessibilityLabel("Close her profile")
        }
        .task { await makePhotos() }
    }

    private func bigButton(_ icon: String, _ c: Color, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 20, weight: .heavy)).foregroundStyle(c)
                .frame(width: 48, height: 48).background(.white, in: Circle()).shadow(color: .black.opacity(0.16), radius: 6, y: 4)
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }

    /// Her three profile photos are made the first time you open her profile (free).
    private func makePhotos() async {
        for kind in Discover.photoKinds { if let img = store.image(card.id, kind) { photos[kind] = img } }
        let api = DiscoverAPI(api: model.api, walletId: model.wallet.walletId ?? WalletInfo.storedId)
        let portrait = card.isMain ? nil : store.data(card.id, "portrait")
        if !card.isMain, portrait == nil || card.sig == nil { return }
        await withTaskGroup(of: Void.self) { group in
            for kind in Discover.photoKinds where photos[kind] == nil {
                loading.insert(kind)
                group.addTask { @MainActor in
                    do {
                        let data = try await api.photo(card.persona, kind: kind, portrait: portrait, sig: card.sig, references: card.isMain ? mainRefs : [])
                        store.put(data, card.id, kind)
                        photos[kind] = UIImage(data: data)
                        onPhoto(kind)
                    } catch {
                        onError(error.localizedDescription)
                    }
                    loading.remove(kind)
                }
            }
        }
    }
}

// MARK: Match

struct MatchView: View {
    let card: Card
    let image: UIImage?
    let onChat: () -> Void
    let onKeep: () -> Void

    var body: some View {
        VStack(spacing: 24) {
            Text("It's a match!").font(.system(size: 44, weight: .heavy))
            Text("\(card.persona.name) liked you back. Say hi, she's waiting.").font(.system(size: 16, weight: .semibold)).opacity(0.9)
                .multilineTextAlignment(.center)
            if let image {
                Image(uiImage: image).resizable().scaledToFill().frame(width: 224, height: 224).clipShape(Circle())
                    .overlay(Circle().stroke(.white, lineWidth: 6))
            }
            Button("Send a message", action: onChat).buttonStyle(PillButton(bg: .white, fg: Light.purple))
            Button("Keep swiping", action: onKeep).buttonStyle(PillButton(bg: .white.opacity(0.2), fg: .white))
        }
        .foregroundStyle(.white).padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(LinearGradient(colors: [Light.purple, Light.pink], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        // Light status-bar text over the purple.
        .preferredColorScheme(.dark)
    }
}

// MARK: Filters

struct FiltersView: View {
    let initial: [PersonaKey: String]
    let onDeal: ([PersonaKey: String]) -> Void
    @State private var f: [PersonaKey: String] = [:]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Shuffle her look").font(.system(size: 24, weight: .heavy))
                    Spacer()
                    Button { f = [:] } label: {
                        Image(systemName: "shuffle").font(.system(size: 17, weight: .bold)).foregroundStyle(Light.purple)
                            .frame(width: 40, height: 40).background(.white, in: Circle())
                    }
                    .accessibilityLabel("All random")
                }
                Text("Pick what you like. Anything left on Any is a surprise.").font(.system(size: 13)).foregroundStyle(Light.sub)
                ForEach(Discover.filterKeys, id: \.self) { key in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(key.label.uppercased()).font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.sub)
                        FlowChips(options: [("", "Any")] + key.options.map { ($0.id, $0.label) }, selected: f[key] ?? "") { id in
                            f[key] = id.isEmpty ? nil : id
                        }
                    }
                }
            }
            .padding(20)
        }
        // Always on screen, under the scrolling options.
        .safeAreaInset(edge: .bottom) {
            Button("See 12 new matches") { onDeal(f) }.buttonStyle(PillButton(bg: Light.purple, fg: .white))
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 6)
                .background(Light.bg)
        }
        .presentationDragIndicator(.visible)
        .foregroundStyle(Light.ink)
        .background(Light.bg)
        .onAppear { f = initial }
        .presentationDetents([.large])
    }
}

/// Wrapping chips (simple flow layout).
struct FlowChips: View {
    let options: [(String, String)]
    let selected: String
    let onPick: (String) -> Void

    var body: some View {
        ChipFlow(spacing: 8) {
            ForEach(options, id: \.0) { id, label in
                Button { onPick(id) } label: {
                    Text(label).font(.system(size: 13, weight: .bold))
                        .foregroundStyle(selected == id ? .white : Light.ink)
                        .padding(.horizontal, 14).frame(height: 36)
                        .background(selected == id ? Light.purple : .white, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected == id ? .isSelected : [])
            }
        }
    }
}

struct ChipFlow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 320
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x + size.width > width, x > 0 { x = 0; y += row + spacing; row = 0 }
            x += size.width + spacing
            row = max(row, size.height)
        }
        return CGSize(width: width, height: y + row)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for s in subviews {
            let size = s.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX, x > bounds.minX { x = bounds.minX; y += row + spacing; row = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            row = max(row, size.height)
        }
    }
}

// MARK: Chats, Calls, Likes

struct ChatRow: Identifiable {
    let id: String
    let persona: Persona
    let image: UIImage?
    let voice: String?
    let last: StoredMessage?
}

struct ChatListView: View {
    enum Mode { case chats, calls, likes }
    @Environment(AppModel.self) private var model
    let mode: Mode
    let onOpenChat: () -> Void
    let onDiscover: () -> Void
    @State private var rows: [ChatRow] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(title).font(.system(size: 30, weight: .heavy)).foregroundStyle(Light.ink)
                Spacer()
                if model.wallet.enabled { CoinChip(balance: model.wallet.balance) }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 12)
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    switch mode {
                    case .chats: chats
                    case .calls: calls
                    case .likes: likes
                    }
                    if rows.count <= 1 {
                        Button(mode == .likes ? "Swipe on Discover" : "Find more matches on Discover", action: onDiscover)
                            .buttonStyle(PillButton(bg: Light.purple, fg: .white)).frame(maxWidth: .infinity).padding(.top, 16)
                    }
                }
                .padding(.horizontal, 16)
            }
        }
        .background(Light.bg)
        .task { rows = loadRows() }
    }

    private var title: String { mode == .chats ? "Chats" : mode == .calls ? "Calls" : "Likes" }

    @ViewBuilder private var chats: some View {
        let fresh = rows.filter { $0.last == nil }
        if !fresh.isEmpty {
            label("NEW MATCHES")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(fresh) { r in
                        Button { open(r.id) } label: {
                            VStack(spacing: 6) {
                                // The ring sits inside her frame, so the scrolling row can't clip it.
                                avatar(r, 68).padding(6).overlay(Circle().strokeBorder(Light.pink, lineWidth: 3))
                                Text(r.persona.name).font(.system(size: 13, weight: .bold)).foregroundStyle(Light.ink)
                            }
                            .frame(width: 84)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(4)
            }
            .padding(.bottom, 8)
        }
        label("MESSAGES")
        ForEach(rows.filter { $0.last != nil }) { r in
            Button { open(r.id) } label: {
                HStack(spacing: 12) {
                    avatar(r, 56)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text("\(r.persona.name), \(r.persona.age)").font(.system(size: 16, weight: .heavy)).foregroundStyle(Light.ink)
                            Spacer()
                            Text(when(r.last?.createdAt)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Color(hex: 0x8A86A0))
                        }
                        HStack(spacing: 8) {
                            let unread = ChatSeen.isUnread(id: r.id, last: r.last)
                            Text(preview(r.last)).font(.system(size: 14, weight: unread ? .bold : .regular))
                                .foregroundStyle(unread ? Light.ink : Light.sub).lineLimit(1)
                            if unread {
                                Spacer(minLength: 0)
                                Circle().fill(Light.purple).frame(width: 10, height: 10)
                                    .accessibilityLabel("New message")
                            }
                        }
                    }
                }
                .padding(12).background(.white, in: RoundedRectangle(cornerRadius: 20))
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder private var calls: some View {
        Text("Call her, or hear the voicemails she left you.").font(.system(size: 14)).foregroundStyle(Light.sub).padding(.bottom, 4)
        ForEach(rows) { r in
            HStack(spacing: 12) {
                avatar(r, 52)
                VStack(alignment: .leading, spacing: 2) {
                    Text(r.persona.name).font(.system(size: 16, weight: .heavy)).foregroundStyle(Light.ink)
                    Text(lastCall(r.last)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Light.sub)
                }
                Spacer()
                Button { open(r.id, then: "voicemails") } label: {
                    Image(systemName: "recordingtape").font(.system(size: 18, weight: .bold)).foregroundStyle(Light.purple)
                        .frame(width: 44, height: 44).background(Color(hex: 0xF3EEFF), in: Circle())
                }
                .buttonStyle(.plain).accessibilityLabel("\(r.persona.name)'s voicemails")
                Button { open(r.id, then: "call") } label: {
                    Image(systemName: "phone.fill").font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 44, height: 44).background(Light.blue, in: Circle())
                }
                .buttonStyle(.plain).accessibilityLabel("Call \(r.persona.name)")
            }
            .padding(12).background(.white, in: RoundedRectangle(cornerRadius: 20))
        }
    }

    @ViewBuilder private var likes: some View {
        Text("Everyone you've matched with. Tap to chat.").font(.system(size: 14)).foregroundStyle(Light.sub).padding(.bottom, 4)
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            ForEach(rows) { r in
                Button { open(r.id) } label: {
                    ZStack(alignment: .bottomLeading) {
                        Color(hex: 0xC9C4DE)
                        if let img = r.image { Image(uiImage: img).resizable().scaledToFill() }
                        LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .center, endPoint: .bottom)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(r.persona.name), \(r.persona.age)").font(.system(size: 18, weight: .heavy))
                            Text(Discover.tags(r.persona).1).font(.system(size: 11, weight: .bold))
                                .padding(.horizontal, 8).padding(.vertical, 2).background(Light.blue, in: RoundedRectangle(cornerRadius: 8))
                        }
                        .foregroundStyle(.white).padding(12)
                    }
                    .aspectRatio(3 / 4, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func label(_ t: String) -> some View {
        Text(t).font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.sub).padding(.top, 4)
    }

    private func avatar(_ r: ChatRow, _ size: CGFloat) -> some View {
        ZStack {
            Color(hex: 0xC9C4DE)
            if let img = r.image { Image(uiImage: img).resizable().scaledToFill() } else {
                Text(String(r.persona.name.prefix(1))).font(.system(size: 20, weight: .heavy)).foregroundStyle(.white)
            }
        }
        .frame(width: size, height: size).clipShape(Circle())
    }

    private func open(_ id: String, then: String? = nil) {
        Task {
            await model.switchChat(id, card: DeckStore().loadCards().first { $0.id == id }, portrait: DeckStore().data(id, "portrait"))
            model.pendingOpen = then
            onOpenChat()
        }
    }

    /// The main chat plus one row per Discover match, newest conversation first.
    private func loadRows() -> [ChatRow] {
        let main = model.vault.flatMap { $0.isMatch ? nil : $0.contents } ?? (try? Vault.openDevice().contents)
        let mainImage = main?.customization?.portraits.first.flatMap { Data(base64Encoded: $0) }.flatMap(UIImage.init(data:)) ?? UIImage(named: "ref-3")
        var out = [ChatRow(id: AppModel.mainChat, persona: main?.customization?.persona ?? .default, image: mainImage,
                           voice: main?.customization?.voice, last: main?.messages.last)]
        let store = DeckStore()
        for c in store.loadCards().filter({ $0.status == .liked && !$0.isMain }).sorted(by: { ($0.decidedAt ?? 0) > ($1.decidedAt ?? 0) }) {
            let contents = model.vault?.matchId == c.id ? model.vault?.contents : Vault.peekMatch(c.id)
            out.append(ChatRow(id: c.id, persona: c.persona, image: store.image(c.id, "portrait"), voice: c.voice, last: contents?.messages.last))
        }
        return out.sorted { ($0.last?.createdAt ?? 0) > ($1.last?.createdAt ?? 0) }
    }

    private func preview(_ m: StoredMessage?) -> String {
        guard let m else { return "New match · say hi 👋" }
        if m.photoId != nil { return m.role == .user ? "You: 📷 Photo" : "📷 Photo" }
        if m.audioId != nil { return "🎙️ Voice note" }
        if m.role == .assistant, let call = Companion.parseCallLog(m.content) { return "📞 Voice call · \(call.length)" }
        return m.role == .user ? "You: \(m.content)" : m.content
    }

    /// The line under her name on the Calls tab: her last call's length, never a voice name.
    private func lastCall(_ m: StoredMessage?) -> String {
        if let m, m.role == .assistant, let call = Companion.parseCallLog(m.content) { return "Last call · \(call.length)" }
        return "Tap to call"
    }

    private func when(_ ms: Double?) -> String {
        guard let ms, ms > 0 else { return "" }
        let d = Date(timeIntervalSince1970: ms / 1000)
        return Calendar.current.isDateInToday(d) ? d.formatted(date: .omitted, time: .shortened) : d.formatted(.dateTime.month(.abbreviated).day())
    }
}

struct IdentifiedString: Identifiable {
    let value: String
    var id: String { value }
}

/// When each chat was last on screen, so the Chats tab can mark messages she sent since.
enum ChatSeen {
    private static let key = "elena.chatSeen"
    static func mark(_ id: String) {
        var seen = UserDefaults.standard.dictionary(forKey: key) as? [String: Double] ?? [:]
        seen[id] = Double(Clock.ms())
        UserDefaults.standard.set(seen, forKey: key)
    }
    /// True when her latest message arrived after you last looked at the chat.
    static func isUnread(id: String, last: StoredMessage?, seen: [String: Double]? = nil) -> Bool {
        let times = seen ?? (UserDefaults.standard.dictionary(forKey: key) as? [String: Double] ?? [:])
        guard let last, last.role == .assistant, let at = times[id] else { return false }
        return Double(last.createdAt) > at
    }
}
