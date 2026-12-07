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

    var body: some View {
        ZStack {
            Light.bg.ignoresSafeArea()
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
                if seconds > 0 { model.saveCall(seconds: seconds) }
                error = err
            }
        }
        .task { await loadVoices() }
        .onDisappear { call.hangUp() }
        .glassSheet(isPresented: $contactSheet) { ContactPhotoSheet(onClose: { contactSheet = false }) }
        .sheet(item: Binding(get: { model.walletPrompt }, set: { model.walletPrompt = $0 })) { p in WalletSheet(prompt: p).environment(\.colorScheme, .light) }
        .foregroundStyle(Light.ink)
    }

    // MARK: Pick

    private var pick: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button(action: onClose) {
                    Image(systemName: "xmark").font(.system(size: 16, weight: .bold)).foregroundStyle(Light.ink)
                        .frame(width: 44, height: 44).background(.white, in: Circle())
                        .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                }
                .accessibilityLabel("Close")
            }
            Button { contactSheet = true } label: {
                ZStack(alignment: .bottomTrailing) {
                    Avatar(image: model.avatar, name: model.herName, size: 124, circle: true)
                        .overlay(Circle().stroke(.white, lineWidth: 4))
                        .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.15), radius: 15, y: 10)
                    Image(systemName: "camera.fill").font(.system(size: 12)).foregroundStyle(Light.ink)
                        .frame(width: 30, height: 30).background(.white, in: Circle())
                        .offset(x: -6, y: -6)
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Change her contact photo")
            .padding(.top, 8)
            Text("Call \(model.herName)").font(.system(size: 30, weight: .heavy)).foregroundStyle(Light.ink).padding(.top, 16)
            Text("Live, just the two of you").font(.system(size: 15, weight: .semibold)).foregroundStyle(Light.sub).padding(.top, 4)
            let vm = model.contents.voicemails
            if !vm.items.isEmpty || vm.firstCallAt != nil {
                Button { showVoicemails = true } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "recordingtape").font(.system(size: 16, weight: .bold)).foregroundStyle(Light.purple)
                            .frame(width: 36, height: 36).background(Color(hex: 0xF3EEFF), in: Circle())
                        Text("Voicemails (\(vm.items.count))").font(.system(size: 15, weight: .heavy))
                        Spacer()
                        let unheard = vm.items.filter { $0.heard != true }.count
                        if unheard > 0 {
                            Text("\(unheard)").font(.system(size: 12, weight: .bold)).foregroundStyle(.white)
                                .padding(.horizontal, 8).frame(minWidth: 24, minHeight: 24).background(Light.purple, in: Capsule())
                        }
                        Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Light.faint)
                    }
                    .foregroundStyle(Light.ink)
                    .padding(.horizontal, 16).frame(height: 60)
                    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                }
                .buttonStyle(PressStyle())
                .padding(.top, 24)
            }
            Spacer()
            if let error {
                Text(error).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color(hex: 0xC0262D)).multilineTextAlignment(.center).padding(.bottom, 12)
            }
            Button(action: startCall) {
                Label("Call \(model.herName)", systemImage: "phone.fill")
                    .font(.system(size: 17, weight: .heavy)).foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 58)
                    .background(Light.blue, in: Capsule())
                    .shadow(color: Light.blue.opacity(0.35), radius: 10, y: 8)
            }
            .buttonStyle(PressStyle())
            Text("\(model.wallet.prices.callPerMinute) coins a minute\(Companion.callsFree ? " · free while in preview" : "") · 18+")
                .font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Light.sub).padding(.top, 12)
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
                        Text("Calling…").font(.system(size: 16, weight: .bold)).foregroundStyle(Light.sub)
                    } else {
                        Text(String(format: "%02d:%02d", secs / 60, secs % 60)).font(.system(size: 15, weight: .bold)).monospacedDigit().foregroundStyle(Light.sub)
                        Label("\(used) coins", systemImage: "circle.circle").font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.coin)
                            .padding(.horizontal, 10).frame(height: 26)
                            .background(.white, in: Capsule())
                            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                    }
                }
                .padding(.top, 20)
                Text(model.herName).font(.system(size: 40, weight: .heavy)).tracking(-1.2).foregroundStyle(Light.ink).padding(.top, 8)
                Spacer(minLength: 12)
                let showCaption = captions && !call.caption.isEmpty
                let size: CGFloat = showCaption ? 148 : 208
                ZStack {
                    if call.stage == .connecting || call.speaking { PingRing(size: size) }
                    Circle().stroke(Light.purple.opacity(0.15), lineWidth: 2).frame(width: size + 28, height: size + 28)
                    if let img = model.avatar {
                        Image(uiImage: img).resizable().scaledToFill().frame(width: size, height: size).clipShape(Circle())
                            .overlay(Circle().stroke(.white, lineWidth: 5))
                            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.18), radius: 20, y: 14)
                    } else {
                        Circle().fill(LinearGradient(colors: [Color(hex: 0xC98B6B), Theme.avatarFallback], startPoint: .top, endPoint: .bottom))
                            .frame(width: size, height: size)
                    }
                }
                .animation(.easeOut(duration: 0.3), value: size)
                if call.stage == .live { VoiceCurves(speaking: call.speaking).frame(height: 60).padding(.top, 20) }
                if showCaption {
                    ScrollView {
                        Text(call.caption).font(.system(size: 15)).foregroundStyle(Light.ink).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .defaultScrollAnchor(.bottom)
                    .frame(maxHeight: 120)
                    .padding(14)
                    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                    .padding(.top, 16)
                }
                Spacer(minLength: 12)
                HStack(spacing: 20) {
                    control(icon: "captions.bubble", label: "Captions", on: captions) { captions.toggle() }
                    Button { call.hangUp() } label: {
                        Image(systemName: "phone.down.fill").font(.system(size: 24)).foregroundStyle(.white)
                            .frame(width: 76, height: 64).background(Light.red, in: Capsule())
                            .shadow(color: Light.red.opacity(0.35), radius: 10, y: 8)
                    }
                    .accessibilityLabel("End call")
                    control(icon: call.muted ? "mic.slash" : "mic", label: call.muted ? "Unmute" : "Mute", on: call.muted) { call.muted.toggle() }
                        .disabled(call.stage != .live)
                }
                .buttonStyle(PressStyle(scale: 0.94))
                Text("\(model.wallet.prices.callPerMinute) coins a minute · free during preview\(Companion.callsFree ? "" : " · \(max(0, model.wallet.balance - used)) left")")
                    .font(.system(size: 12, weight: .semibold)).foregroundStyle(Light.sub).padding(.top, 14)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 12)
        }
    }

    private func control(icon: String, label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 22, weight: .semibold)).foregroundStyle(on ? .white : Light.ink)
                .frame(width: 64, height: 64)
                .background(on ? Light.purple : .white, in: Circle())
                .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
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
        Circle().stroke(Light.purple.opacity(0.3), lineWidth: 2)
            .frame(width: size, height: size)
            .scaleEffect(animate ? 1.35 : 1)
            .opacity(animate ? 0 : 1)
            .onAppear { withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { animate = true } }
    }
}

/// Five glowing curves that move while she speaks.
struct VoiceCurves: View {
    let speaking: Bool
    private let colors: [UInt32] = [0xC9B4FA, 0xA57BF6, 0x7B2FF2, 0xA57BF6, 0x2F8CF0]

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
                    g.addFilter(.shadow(color: Color(hex: hex).opacity(0.35), radius: 3))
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
                        Image(systemName: "chevron.left").font(.system(size: 16, weight: .bold)).foregroundStyle(Light.ink)
                            .frame(width: 44, height: 44).background(.white, in: Circle())
                            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                    }
                    .accessibilityLabel("Back")
                    Text("Voicemails").font(.system(size: 28, weight: .heavy)).foregroundStyle(Light.ink)
                }
                Text("\(model.herName) leaves you these when you're not around. \(price) coins to listen to each one the first time; replays are free.")
                    .font(.system(size: 13.5, weight: .semibold)).foregroundStyle(Light.sub)
                if items.isEmpty {
                    VStack(spacing: 6) {
                        Text("No voicemails yet").font(.system(size: 17, weight: .heavy)).foregroundStyle(Light.ink)
                        Text("\(model.herName) will leave you one when you're not around. You'll see it here.")
                            .font(.system(size: 14, weight: .semibold)).foregroundStyle(Light.sub).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 40)
                }
                ForEach(items) { v in
                    row(v, price: price)
                }
                if model.wallet.payments && Voicemails.bonusAvailable(state) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Want 2 more from \(model.herName)?").font(.system(size: 15, weight: .heavy)).foregroundStyle(Light.ink)
                        Text("Top up your coins and she'll leave you 2 more voicemails.").font(.system(size: 13, weight: .semibold)).foregroundStyle(Light.sub)
                        Button("Top up") { model.walletPrompt = WalletPrompt(reason: .voicemailMore) }
                            .font(.system(size: 13, weight: .heavy)).foregroundStyle(.white)
                            .padding(.horizontal, 16).frame(height: 36).background(Light.purple, in: Capsule())
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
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
                            if loading == v.id { ProgressView().tint(locked || isPlaying ? .white : Light.purple) }
                            else { Image(systemName: isPlaying ? "pause.fill" : locked ? "lock.fill" : "play.fill").font(.system(size: 14)) }
                        }
                        .foregroundStyle(locked || isPlaying ? .white : Light.purple)
                        .frame(width: 44, height: 44).background(locked || isPlaying ? Light.purple : Color(hex: 0xF3EEFF), in: Circle())
                        if v.heard != true {
                            Circle().fill(Light.blue).frame(width: 12, height: 12)
                                .overlay(Circle().stroke(.white, lineWidth: 2)).offset(x: -1, y: -1)
                        }
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            Text(model.herName).font(.system(size: 15, weight: .heavy)).foregroundStyle(Light.ink)
                            Spacer()
                            Text(Voicemails.listTime(v.at, now: Clock.ms())).font(.system(size: 12, weight: .semibold)).foregroundStyle(Light.sub)
                        }
                        HStack {
                            Text(loading == v.id ? "Getting her message…" : locked ? "Voicemail" : (v.transcript ?? "Voicemail"))
                                .lineLimit(1).font(.system(size: 13, weight: .semibold)).foregroundStyle(Light.sub)
                            Spacer()
                            if locked {
                                Text("\(price) coins").font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.coin)
                                    .padding(.horizontal, 9).padding(.vertical, 3).background(Color(hex: 0xEEF6E3), in: Capsule())
                            } else {
                                Text(Companion.clock(v.seconds)).font(.system(size: 12, weight: .bold)).monospacedDigit().foregroundStyle(Light.sub)
                            }
                        }
                    }
                }
                if playing == v.id {
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color(hex: 0xE6E3EF))
                            Capsule().fill(Light.purple).frame(width: geo.size.width * clip.progress)
                        }
                    }
                    .frame(height: 4).padding(.leading, 56)
                    if let t = v.transcript {
                        Text(t).font(.system(size: 14)).foregroundStyle(Light.ink).padding(.leading, 56)
                    }
                }
            }
            .padding(.vertical, 12)
            .padding(.horizontal, 12)
            .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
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
