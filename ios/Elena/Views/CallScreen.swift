import SwiftUI

/// Live voice call with her, plus her voicemails (CallScreen + VoicemailList on the web).
struct CallScreen: View {
    @Environment(AppModel.self) private var model
    let startOnVoicemails: Bool
    let onClose: () -> Void

    @State private var call = CallSession()
    @State private var voices: [(id: String, name: String)] = [("velvet", "Velvet"), ("honey", "Honey"), ("midnight", "Midnight")]
    @State private var voice = ""
    @State private var error: String?
    @State private var captions = true
    @State private var showVoicemails = false
    @State private var contactSheet = false
    @State private var now = Date()

    private var voiceName: String {
        if let own = model.herVoice { return Voices.name(own) }
        return voices.first { $0.id == voice }?.name ?? voices.first?.name ?? "Her"
    }

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            if call.stage == .pick {
                if showVoicemails {
                    VoicemailList(onBack: { showVoicemails = false })
                } else {
                    pick
                }
            } else {
                live
            }
        }
        .onAppear {
            showVoicemails = startOnVoicemails
            call.onEnd = { seconds, err in
                if seconds > 0 { model.saveCall(seconds: seconds, voiceName: voiceName) }
                error = err
            }
        }
        .task { await loadVoices() }
        .onDisappear { call.hangUp() }
        .glassSheet(isPresented: $contactSheet) { ContactPhotoSheet(onClose: { contactSheet = false }) }
        .sheet(item: Binding(get: { model.walletPrompt }, set: { model.walletPrompt = $0 })) { p in WalletSheet(prompt: p) }
    }

    // MARK: Pick

    private var pick: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button(action: onClose) {
                    Image(systemName: "xmark").font(.system(size: 16, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
                        .frame(width: 44, height: 44).background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
                }
                .accessibilityLabel("Close")
            }
            Button { contactSheet = true } label: {
                ZStack(alignment: .bottomTrailing) {
                    Avatar(image: model.avatar, name: model.herName, size: 56, circle: true)
                    Image(systemName: "camera.fill").font(.system(size: 9)).foregroundStyle(.black)
                        .frame(width: 20, height: 20).background(.white, in: Circle())
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Change her contact photo")
            .padding(.top, 8)
            Text("Call \(model.herName)").font(.system(size: 26, weight: .semibold)).padding(.top, 14)
            Text("Live voice, just the two of you").font(.system(size: 15)).foregroundStyle(.white.opacity(0.6)).padding(.top, 4)
            let vm = model.contents.voicemails
            if !vm.items.isEmpty || vm.firstCallAt != nil {
                Button { showVoicemails = true } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "recordingtape").font(.system(size: 17))
                        Text("Voicemails (\(vm.items.count))").font(.system(size: 15, weight: .semibold))
                        Spacer()
                        let unheard = vm.items.filter { $0.heard != true }.count
                        if unheard > 0 {
                            Text("\(unheard)").font(.system(size: 12, weight: .bold)).foregroundStyle(.white)
                                .padding(.horizontal, 8).frame(minWidth: 24, minHeight: 24).background(Theme.unread, in: Capsule())
                        }
                        Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.4))
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16).frame(height: 56)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
                }
                .buttonStyle(PressStyle())
                .padding(.top, 24)
            }
            Spacer()
            if let error {
                Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText).multilineTextAlignment(.center).padding(.bottom, 12)
            }
            Button(action: startCall) {
                Label("Call \(model.herName)", systemImage: "phone.fill")
                    .font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.ink)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(Theme.text, in: RoundedRectangle(cornerRadius: 16))
            }
            .buttonStyle(PressStyle())
            Text("\(model.wallet.prices.callPerMinute) coins a minute\(Companion.callsFree ? " · free while in preview" : "") · 18+")
                .font(.system(size: 12)).foregroundStyle(.white.opacity(0.6)).padding(.top, 10)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 16)
        .frame(maxWidth: 448)
    }

    // MARK: Live

    private var live: some View {
        TimelineView(.periodic(from: .now, by: 0.5)) { ctx in
            let secs = call.startedAt.map { max(0, Int(ctx.date.timeIntervalSince($0))) } ?? 0
            let used = Companion.callCost(seconds: max(secs, 1), perMinute: model.wallet.prices.callPerMinute)
            VStack(spacing: 0) {
                HStack(spacing: 10) {
                    if call.stage == .connecting {
                        Text("Calling…").font(.system(size: 16)).foregroundStyle(.white.opacity(0.7))
                    } else {
                        Text(String(format: "%02d:%02d", secs / 60, secs % 60)).font(Theme.mono(15))
                        Label("\(used) coins", systemImage: "circle.circle").font(.system(size: 12, weight: .medium))
                            .padding(.horizontal, 10).frame(height: 26)
                            .overlay(Capsule().stroke(Theme.chipBorder))
                    }
                }
                .padding(.top, 20)
                Text(model.herName).font(.system(size: 40, weight: .medium)).tracking(-1.4).padding(.top, 18)
                Text("\(voiceName) voice").font(Theme.mono(11)).foregroundStyle(.white.opacity(0.55)).padding(.top, 2)
                Spacer(minLength: 12)
                let showCaption = captions && !call.caption.isEmpty
                let size: CGFloat = showCaption ? 148 : 208
                ZStack {
                    if call.stage == .connecting || call.speaking { PingRing(size: size) }
                    Circle().stroke(Theme.border, lineWidth: 1).frame(width: size + 20, height: size + 20)
                    if let img = model.avatar {
                        Image(uiImage: img).resizable().scaledToFill().frame(width: size, height: size).clipShape(Circle())
                    } else {
                        Circle().fill(LinearGradient(colors: [Color(hex: 0xC98B6B), Theme.avatarFallback], startPoint: .top, endPoint: .bottom))
                            .frame(width: size, height: size)
                    }
                }
                .animation(.easeOut(duration: 0.3), value: size)
                if call.stage == .live { VoiceCurves(speaking: call.speaking).frame(height: 60).padding(.top, 20) }
                if showCaption {
                    ScrollView {
                        Text(call.caption).font(.system(size: 15)).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .defaultScrollAnchor(.bottom)
                    .frame(maxHeight: 120)
                    .padding(14)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
                    .padding(.top, 16)
                }
                Spacer(minLength: 12)
                HStack(spacing: 20) {
                    control(icon: "captions.bubble", label: "Captions", on: captions) { captions.toggle() }
                    Button { call.hangUp() } label: {
                        Image(systemName: "phone.down.fill").font(.system(size: 24)).foregroundStyle(.white)
                            .frame(width: 76, height: 64).background(Theme.red, in: RoundedRectangle(cornerRadius: 18))
                    }
                    .accessibilityLabel("End call")
                    control(icon: call.muted ? "mic.slash" : "mic", label: call.muted ? "Unmute" : "Mute", on: call.muted) { call.muted.toggle() }
                        .disabled(call.stage != .live)
                }
                .buttonStyle(PressStyle(scale: 0.94))
                Text("\(model.wallet.prices.callPerMinute) coins a minute · free during preview\(Companion.callsFree ? "" : " · \(max(0, model.wallet.balance - used)) left")")
                    .font(Theme.mono(11)).foregroundStyle(.white.opacity(0.5)).padding(.top, 14)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 12)
        }
    }

    private func control(icon: String, label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 22)).foregroundStyle(on ? Theme.ink : .white)
                .frame(width: 64, height: 64)
                .background(on ? Theme.text : Color(hex: 0x1C1C1E), in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).stroke(on ? .clear : Color(hex: 0x2C2C2F)))
        }
        .accessibilityLabel(label)
    }

    // MARK: Actions

    private func loadVoices() async {
        guard let res = try? await model.api.post("call", ["action": "voices"]), let list = res.body["voices"]?.array, !list.isEmpty else { return }
        let parsed = list.compactMap { v -> (id: String, name: String)? in
            guard let id = v["id"]?.string else { return nil }
            return (id, v["name"]?.string ?? id)
        }
        guard !parsed.isEmpty else { return }
        voices = parsed
        let def = res.body["defaultId"]?.string
        voice = parsed.contains { $0.id == def } ? def! : parsed[0].id
    }

    private func startCall() {
        error = nil
        call.stage = .connecting
        Task {
            guard await CallSession.requestMic() else {
                call.stage = .pick
                error = "Allow the microphone to talk to \(model.herName)."
                return
            }
            let ctx = model.callContext()
            let body: [String: Any] = ["action": "session", "walletId": orNull(model.wallet.walletId ?? WalletInfo.storedId), "voice": model.herVoice ?? voice, "persona": jsonObject(model.persona), "context": ctx.context]
            guard let res = try? await model.api.post("call", body), (200..<300).contains(res.status),
                let signed = res.body["signedUrl"]?.string
            else {
                call.stage = .pick
                error = "She can't pick up right now."
                return
            }
            var vars = ctx.variables
            if case .object(let server)? = res.body["variables"] {
                for (k, v) in server { if let s = v.string { vars[k] = s } }
            }
            if vars["first_message"] == nil, let first = res.body["firstMessage"]?.string { vars["first_message"] = first }
            call.start(signedUrl: signed, variables: vars)
        }
    }
}

private struct PingRing: View {
    let size: CGFloat
    @State private var animate = false
    var body: some View {
        Circle().stroke(.white.opacity(0.3), lineWidth: 2)
            .frame(width: size, height: size)
            .scaleEffect(animate ? 1.35 : 1)
            .opacity(animate ? 0 : 1)
            .onAppear { withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { animate = true } }
    }
}

/// Five glowing curves that move while she speaks.
struct VoiceCurves: View {
    let speaking: Bool
    private let colors: [UInt32] = [0xF5C451, 0x5FD39A, 0x6EA8FE, 0xF07FB3, 0xA78BFA]

    var body: some View {
        TimelineView(.animation) { ctx in
            let t = ctx.date.timeIntervalSinceReferenceDate
            Canvas { g, size in
                for (i, hex) in colors.enumerated() {
                    let phase = t * 3 + Double(i) * 0.9
                    let amp = (0.35 + 0.15 * sin(t * 2.2 + Double(i))) * size.height / 2 * (speaking ? 1 : 0.08)
                    var p = Path()
                    p.move(to: CGPoint(x: 0, y: size.height / 2))
                    p.addCurve(
                        to: CGPoint(x: size.width, y: size.height / 2),
                        control1: CGPoint(x: size.width * 0.33, y: size.height / 2 - amp * sin(phase)),
                        control2: CGPoint(x: size.width * 0.66, y: size.height / 2 + amp * cos(phase * 1.1)))
                    g.addFilter(.shadow(color: Color(hex: hex).opacity(0.6), radius: 4))
                    g.stroke(p, with: .color(Color(hex: hex)), lineWidth: 2)
                }
            }
        }
        .animation(.easeOut(duration: 0.3), value: speaking)
    }
}

// MARK: Voicemails

struct VoicemailList: View {
    @Environment(AppModel.self) private var model
    let onBack: () -> Void
    @State private var playing: String?
    @State private var loading: String?
    @State private var clip = AudioClip()

    var body: some View {
        let state = model.contents.voicemails
        let items = state.items.sorted { $0.at > $1.at }
        let price = model.wallet.prices.voicemail
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) {
                    Button(action: onBack) {
                        Image(systemName: "chevron.left").font(.system(size: 16, weight: .semibold)).foregroundStyle(.white)
                            .frame(width: 44, height: 44).background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
                    }
                    .accessibilityLabel("Back")
                    Text("Voicemails").font(.system(size: 22, weight: .semibold))
                }
                Text("\(model.herName) leaves you these when you're not around. \(price) coins to listen to each one the first time; replays are free.")
                    .font(.system(size: 14)).foregroundStyle(.white.opacity(0.6))
                if items.isEmpty {
                    VStack(spacing: 6) {
                        Text("No voicemails yet").font(.system(size: 16, weight: .semibold))
                        Text("\(model.herName) will leave you one when you're not around. You'll see it here.")
                            .font(.system(size: 14)).foregroundStyle(.white.opacity(0.6)).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 40)
                }
                ForEach(items) { v in
                    row(v, price: price)
                    Divider().overlay(Theme.border)
                }
                if model.wallet.payments && Voicemails.bonusAvailable(state) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Want 2 more from \(model.herName)?").font(.system(size: 16, weight: .semibold))
                        Text("Top up your coins and she'll leave you 2 more voicemails.").font(.system(size: 14)).foregroundStyle(.white.opacity(0.65))
                        Button("Top up") { model.walletPrompt = WalletPrompt(reason: .voicemailMore) }
                            .font(.system(size: 14, weight: .semibold)).foregroundStyle(.black)
                            .padding(.horizontal, 16).frame(height: 36).background(Theme.gold, in: Capsule())
                    }
                    .padding(16)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
                }
            }
            .padding(24)
        }
        .onDisappear { clip.stop() }
    }

    private func row(_ v: Voicemail, price: Int) -> some View {
        let locked = v.audioId == nil
        let isPlaying = playing == v.id && clip.playing
        return Button { tap(v) } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    ZStack(alignment: .topLeading) {
                        Group {
                            if loading == v.id { ProgressView().tint(.white) }
                            else { Image(systemName: isPlaying ? "pause.fill" : locked ? "lock.fill" : "play.fill").font(.system(size: 14)) }
                        }
                        .frame(width: 44, height: 44).background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                        if v.heard != true {
                            Circle().fill(Theme.unread).frame(width: 10, height: 10)
                                .overlay(Circle().stroke(Theme.background, lineWidth: 2)).offset(x: -2, y: 0)
                        }
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            Text(model.herName).font(.system(size: 16, weight: .semibold))
                            Spacer()
                            Text(Voicemails.listTime(v.at, now: Clock.ms())).font(Theme.mono(11)).foregroundStyle(.white.opacity(0.5))
                        }
                        HStack {
                            Text(loading == v.id ? "Getting her message…" : locked ? "Voicemail" : (v.transcript ?? "Voicemail"))
                                .lineLimit(1).font(.system(size: 13)).foregroundStyle(.white.opacity(0.6))
                            Spacer()
                            if locked {
                                Text("\(price) coins").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.gold)
                                    .padding(.horizontal, 8).padding(.vertical, 2).background(Theme.gold.opacity(0.15), in: Capsule())
                            } else {
                                Text(Companion.clock(v.seconds)).font(.system(size: 13)).monospacedDigit().foregroundStyle(.white.opacity(0.6))
                            }
                        }
                    }
                }
                if playing == v.id {
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(.white.opacity(0.15))
                            Capsule().fill(.white).frame(width: geo.size.width * clip.progress)
                        }
                    }
                    .frame(height: 4).padding(.leading, 56)
                    if let t = v.transcript {
                        Text(t).font(.system(size: 14)).foregroundStyle(.white.opacity(0.8)).padding(.leading, 56)
                    }
                }
            }
            .foregroundStyle(.white)
            .padding(.vertical, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(loading != nil)
    }

    private func tap(_ v: Voicemail) {
        if let audioId = v.audioId {
            if playing == v.id { clip.toggle(); return }
            clip.stop()
            clip = AudioClip()
            clip.load(model.media(audioId))
            playing = v.id
            clip.toggle()
            model.markHeard(v.id)
        } else {
            loading = v.id
            Task {
                let data = await model.unlockVoicemail(v.id)
                loading = nil
                if let data {
                    clip.stop()
                    clip = AudioClip()
                    clip.load(data)
                    playing = v.id
                    clip.toggle()
                    model.markHeard(v.id)
                }
            }
        }
    }
}
