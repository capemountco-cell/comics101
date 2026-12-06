import AVFoundation
import SwiftUI

/// One message: a call log card, a voice note, a photo, or a text bubble.
struct MessageRow: View {
    @Environment(AppModel.self) private var model
    let message: StoredMessage
    let onPhoto: () -> Void
    let onCall: () -> Void

    var body: some View {
        if message.role == .assistant, let call = Companion.parseCallLog(message.content) {
            CallLogCard(length: call.length, voice: call.voice, action: onCall)
        } else if let audioId = message.audioId {
            VoiceNoteBubble(audioId: audioId, transcript: message.content.replacingOccurrences(of: "[voice note] ", with: ""))
        } else if let photoId = message.photoId, let locked = message.locked {
            LockedPhotoCard(photoId: photoId, messageId: message.id, cost: locked.cost)
        } else if let photoId = message.photoId {
            Button(action: onPhoto) {
                Group {
                    if let img = model.image(photoId) {
                        Image(uiImage: img).resizable().scaledToFit()
                    } else {
                        Theme.card.frame(height: 280)
                    }
                }
                .frame(width: 224)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16))
                .overlay(UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16).stroke(Theme.border))
            }
            .buttonStyle(PressStyle(scale: 0.98))
            .accessibilityLabel("Photo from \(model.herName)")
        } else {
            TextBubble(text: message.content, role: message.role)
        }
    }
}

/// A photo she sent that isn't paid for yet: the server's few-pixel preview, blurred, and a
/// button that pays its coins and reveals the real photo.
struct LockedPhotoCard: View {
    @Environment(AppModel.self) private var model
    let photoId: String
    let messageId: String
    let cost: Int

    var body: some View {
        let shape = UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16)
        let busy = model.unlocking == messageId
        ZStack {
            if let img = model.image(photoId) {
                Image(uiImage: img).resizable().interpolation(.high).scaledToFill()
                    .blur(radius: 18).scaleEffect(1.25)
            } else {
                Theme.card
            }
            LinearGradient(colors: [.black.opacity(0.1), .black.opacity(0.2), .black.opacity(0.6)], startPoint: .top, endPoint: .bottom)
            VStack(spacing: 12) {
                Spacer()
                Image(systemName: "lock.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(.ultraThinMaterial, in: Circle())
                Text("\(model.herName)'s photo is ready")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                Button {
                    Task { await model.unlockPhoto(messageId) }
                } label: {
                    Text(busy ? "Unlocking…" : "Unlock · \(cost) coins")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(.white, in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(PressStyle(scale: 0.98))
                .disabled(busy)
                .opacity(busy ? 0.6 : 1)
            }
            .padding(16)
        }
        .frame(width: 224, height: 336)
        .clipShape(shape)
        .overlay(shape.stroke(Theme.border))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Locked photo from \(model.herName)")
    }
}

struct TextBubble: View {
    @Environment(AppModel.self) private var model
    let text: String
    let role: Role
    var copyable = true

    var body: some View {
        let user = role == .user
        let shape = UnevenRoundedRectangle(
            topLeadingRadius: 16, bottomLeadingRadius: user ? 16 : 6,
            bottomTrailingRadius: user ? 6 : 16, topTrailingRadius: 16)
        HStack {
            if user { Spacer(minLength: 0) }
            Text(text)
                .font(.system(size: 15))
                .foregroundStyle(user ? Theme.ink : .white)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(user ? Theme.text : Theme.card, in: shape)
                .overlay { if !user { shape.stroke(Theme.border) } }
                .frame(maxWidth: UIScreen.main.bounds.width * 0.78, alignment: user ? .trailing : .leading)
                .onTapGesture {
                    guard copyable else { return }
                    UIPasteboard.general.string = text
                    model.show("Copied")
                }
            if !user { Spacer(minLength: 0) }
        }
    }
}

struct TypingIndicator: View {
    @State private var phase = false
    var body: some View {
        HStack(spacing: 5) {
            ForEach(0..<3) { i in
                Circle().fill(.white.opacity(0.6)).frame(width: 7, height: 7)
                    .offset(y: phase ? -3 : 2)
                    .animation(.easeInOut(duration: 0.45).repeatForever().delay(Double(i) * 0.15), value: phase)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16))
        .overlay(UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16).stroke(Theme.border))
        .onAppear { phase = true }
    }
}

struct CallLogCard: View {
    let length: String
    let voice: String?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: "phone.fill").font(.system(size: 15)).foregroundStyle(Theme.green)
                    .frame(width: 36, height: 36).background(Theme.greenTint, in: RoundedRectangle(cornerRadius: 10))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Voice call").font(.system(size: 14, weight: .medium)).foregroundStyle(.white)
                    Text(voice.map { "\(length) · \($0) voice" } ?? length).font(Theme.mono(11)).foregroundStyle(.white.opacity(0.55))
                }
                Spacer()
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.4))
            }
            .padding(.horizontal, 14).padding(.vertical, 12)
            .frame(width: 256)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
        }
        .buttonStyle(PressStyle(scale: 0.98))
    }
}

/// Plays one stored audio clip (voice notes and voicemails).
@MainActor
@Observable
final class AudioClip: NSObject, AVAudioPlayerDelegate {
    var playing = false
    var progress: Double = 0
    var duration: Double?
    private var player: AVAudioPlayer?
    private var timer: Timer?

    func load(_ data: Data?) {
        guard player == nil, let data, let p = try? AVAudioPlayer(data: data) else { return }
        p.delegate = self
        player = p
        duration = p.duration
    }

    func toggle() {
        guard let player else { return }
        if playing {
            player.pause()
            playing = false
            timer?.invalidate()
        } else {
            try? AVAudioSession.sharedInstance().setCategory(.playback)
            try? AVAudioSession.sharedInstance().setActive(true)
            player.play()
            playing = true
            timer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
                Task { @MainActor in
                    guard let self, let p = self.player else { return }
                    self.progress = p.duration > 0 ? p.currentTime / p.duration : 0
                }
            }
        }
    }

    func stop() {
        player?.stop()
        player?.currentTime = 0
        playing = false
        progress = 0
        timer?.invalidate()
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in
            self.playing = false
            self.progress = 0
            self.timer?.invalidate()
        }
    }
}

struct VoiceNoteBubble: View {
    @Environment(AppModel.self) private var model
    let audioId: String
    let transcript: String
    @State private var clip = AudioClip()

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Button { clip.load(model.media(audioId)); clip.toggle() } label: {
                    Image(systemName: clip.playing ? "pause.fill" : "play.fill")
                        .font(.system(size: 15)).foregroundStyle(.black)
                        .frame(width: 40, height: 40).background(.white, in: Circle())
                }
                .buttonStyle(PressStyle(scale: 0.94))
                .accessibilityLabel(clip.playing ? "Pause voice note" : "Play voice note")
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.15))
                        Capsule().fill(.white).frame(width: geo.size.width * clip.progress)
                    }
                }
                .frame(height: 4)
                Text(clip.duration.map { Companion.clock(Int($0.rounded())) } ?? "…")
                    .font(Theme.mono(11)).foregroundStyle(.white.opacity(0.6))
            }
            if !transcript.isEmpty {
                Text(transcript).font(.system(size: 13)).foregroundStyle(.white.opacity(0.7))
            }
        }
        .padding(12)
        .frame(width: 256)
        .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16))
        .overlay(UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16).stroke(Theme.border))
        .onAppear { clip.load(model.media(audioId)) }
        .onDisappear { clip.stop() }
    }
}

/// The card shown while she's taking a photo.
struct PhotoProgressView: View {
    let progress: PhotoProgressState
    let name: String
    var label: String?
    var fullWidth = false
    @State private var pulse = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.12)) { ctx in
            let pct = progress.percent(at: ctx.date)
            VStack(alignment: .leading, spacing: 8) {
                Spacer()
                Text(title).font(.system(size: 12)).foregroundStyle(.white.opacity(0.7))
                Text("\(Int(pct))%").font(.system(size: 24, weight: .semibold)).monospacedDigit()
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.15))
                        Capsule().fill(.white).frame(width: geo.size.width * pct / 100)
                    }
                }
                .frame(height: 6)
            }
            .padding(16)
            .frame(width: fullWidth ? nil : 208, height: fullWidth ? 96 : 288)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(Theme.card, in: UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16))
            .overlay(UnevenRoundedRectangle(topLeadingRadius: 16, bottomLeadingRadius: 6, bottomTrailingRadius: 16, topTrailingRadius: 16).stroke(Theme.border))
            .opacity(pulse ? 0.85 : 1)
        }
        .onAppear { withAnimation(.easeInOut(duration: 1).repeatForever()) { pulse = true } }
    }

    private var title: String {
        if let label { return progress.done ? "Done" : label }
        if progress.done { return "Here it comes" }
        return progress.attempt > 1 ? "Trying another shot…" : "\(name) is taking a photo…"
    }
}
