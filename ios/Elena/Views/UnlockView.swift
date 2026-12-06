import CryptoKit
import SwiftUI

/// Pattern login (/unlock): draw a pattern to open a private chat; a new pattern is confirmed
/// once and becomes a login.
struct UnlockView: View {
    @Environment(AppModel.self) private var model
    let onDone: () -> Void

    enum Stage { case draw, confirm, name }
    @State private var stage: Stage = .draw
    @State private var first: [Int] = []
    @State private var busy = false
    @State private var error: String?
    @State private var name = ""
    @State private var lockError = false
    @FocusState private var nameFocused: Bool

    var body: some View {
        ZStack {
            RadialGradient(colors: [Color(hex: 0x181818), Color(hex: 0x0B0B0B)], center: UnitPoint(x: 0.5, y: 0.45), startRadius: 0, endRadius: 520)
                .ignoresSafeArea()
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 10) {
                    Image(systemName: stage == .draw ? "key" : "person")
                        .font(.system(size: 15)).frame(width: 36, height: 36)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Theme.border))
                    Text(kicker).font(.system(size: 12, weight: .medium)).tracking(3.6).foregroundStyle(.white.opacity(0.6))
                }
                Text(title).font(.system(size: 28, weight: .semibold)).padding(.top, 20)
                Text(sub).font(.system(size: 15)).foregroundStyle(.white.opacity(0.65)).padding(.top, 8)
                Spacer()
                if stage == .name {
                    nameStage
                } else {
                    PatternLockView(error: lockError, onComplete: complete)
                        .frame(maxWidth: .infinity)
                    statusLine.frame(maxWidth: .infinity).padding(.top, 16)
                    Spacer()
                    footer
                }
            }
            .padding(24)
        }
    }

    private var kicker: String {
        switch stage { case .draw: "LOG IN"; case .confirm: "CREATE YOUR LOGIN"; case .name: "YOU'RE IN" }
    }
    private var title: String {
        switch stage { case .draw: "Draw your pattern"; case .confirm: "Draw it again"; case .name: "What should \(model.herName) call you?" }
    }
    private var sub: String {
        switch stage {
        case .draw: "Your pattern opens your private chats. No email or password."
        case .confirm: "This pattern is new, so it becomes your login. Draw it once more to confirm."
        case .name: "Optional. Only saved in this private chat."
        }
    }

    @ViewBuilder private var statusLine: some View {
        if busy {
            Text("Opening…").font(.system(size: 14)).foregroundStyle(.white.opacity(0.6))
        } else if let error {
            Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText)
        } else if stage == .confirm {
            Button("Use a different pattern") { stage = .draw; first = [] }
                .font(.system(size: 14, weight: .medium)).foregroundStyle(.white.opacity(0.8))
        } else {
            Text(" ").font(.system(size: 14))
        }
    }

    @ViewBuilder private var footer: some View {
        if stage == .draw {
            VStack(spacing: 14) {
                Text("First time? Draw any pattern you'll remember to create your login.")
                    .font(.system(size: 13)).foregroundStyle(.white.opacity(0.55)).multilineTextAlignment(.center)
                Button("Continue without logging in") {
                    Task { await model.logOutQuietly(); onDone() }
                }
                .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 48)
            }
            .frame(maxWidth: .infinity)
        } else if stage == .confirm {
            Text("Remember it. There's no reset: if you forget this pattern, this chat can't be opened again.")
                .font(.system(size: 13)).foregroundStyle(Theme.gold.opacity(0.9)).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
        }
    }

    private var nameStage: some View {
        VStack(spacing: 14) {
            TextField("Your name", text: $name)
                .textContentType(.givenName)
                .focused($nameFocused)
                .onChange(of: name) { _, v in if v.count > 40 { name = String(v.prefix(40)) } }
                .inputStyle()
                .onAppear { nameFocused = true }
            PrimaryButton(title: name.trimmingCharacters(in: .whitespaces).isEmpty ? "Skip" : "Continue") {
                let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
                model.saveName(n.isEmpty ? nil : n)
                onDone()
            }
            Spacer()
        }
    }

    private func flashError(_ text: String) {
        error = text
        lockError = true
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            lockError = false
        }
    }

    private func complete(_ pattern: [Int]) {
        guard !busy else { return }
        error = nil
        if pattern.count < Pattern.minDots { flashError("Connect at least 4 dots."); return }
        if stage == .confirm {
            guard pattern == first else {
                stage = .draw
                first = []
                flashError("Those didn't match. Start again.")
                return
            }
            open(pattern, create: true)
            return
        }
        busy = true
        Task.detached(priority: .userInitiated) {
            let derived = Vault.derive(pattern)
            await MainActor.run {
                busy = false
                if Vault.knownVaults.contains(derived.id) {
                    unlock(derived, create: false)
                } else {
                    first = pattern
                    stage = .confirm
                }
            }
        }
    }

    private func open(_ pattern: [Int], create: Bool) {
        busy = true
        Task.detached(priority: .userInitiated) {
            let derived = Vault.derive(pattern)
            await MainActor.run {
                busy = false
                unlock(derived, create: create)
            }
        }
    }

    private func unlock(_ derived: (key: SymmetricKey, id: String), create: Bool) {
        do {
            let v = try Vault.openPattern(id: derived.id, key: derived.key, create: create)
            model.openPrivate(v)
            if create { stage = .name } else { onDone() }
        } catch {
            flashError("That chat couldn't be opened.")
        }
    }
}

/// The 5×5 pattern grid.
struct PatternLockView: View {
    var error = false
    let onComplete: ([Int]) -> Void

    @State private var pattern: [Int] = []
    @State private var finger: CGPoint?

    var body: some View {
        GeometryReader { geo in
            let side = min(geo.size.width, geo.size.height)
            let scale = side / 500
            let center = { (d: Int) in CGPoint(x: (50 + CGFloat(Pattern.col(d)) * 100) * scale, y: (50 + CGFloat(Pattern.row(d)) * 100) * scale) }
            let color: Color = error ? Color(hex: 0xF87171) : .white
            ZStack {
                Path { p in
                    for (i, d) in pattern.enumerated() {
                        if i == 0 { p.move(to: center(d)) } else { p.addLine(to: center(d)) }
                    }
                }
                .stroke(color.opacity(0.9), style: StrokeStyle(lineWidth: 7 * scale, lineCap: .round, lineJoin: .round))
                if let last = pattern.last, let finger {
                    Path { p in p.move(to: center(last)); p.addLine(to: finger) }
                        .stroke(color.opacity(0.5), style: StrokeStyle(lineWidth: 7 * scale, lineCap: .round))
                }
                ForEach(0..<25, id: \.self) { d in
                    let on = pattern.contains(d)
                    ZStack {
                        if on { Circle().fill(color.opacity(0.16)).frame(width: 68 * scale, height: 68 * scale) }
                        Circle().fill(on ? color : Color(hex: 0x5F5F5F)).frame(width: (on ? 34 : 24) * scale, height: (on ? 34 : 24) * scale)
                    }
                    .position(center(d))
                }
            }
            .frame(width: side, height: side)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { v in
                        finger = v.location
                        for d in 0..<25 {
                            let c = center(d)
                            if hypot(c.x - v.location.x, c.y - v.location.y) <= 38 * scale {
                                let next = Pattern.extend(pattern, with: d)
                                if next != pattern {
                                    pattern = next
                                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                }
                            }
                        }
                    }
                    .onEnded { _ in
                        finger = nil
                        let done = pattern
                        if !done.isEmpty { onComplete(done) }
                        Task {
                            try? await Task.sleep(for: .milliseconds(error ? 700 : 250))
                            pattern = []
                        }
                    })
        }
        .frame(width: min(300, UIScreen.main.bounds.height * 0.38), height: min(300, UIScreen.main.bounds.height * 0.38))
    }
}
