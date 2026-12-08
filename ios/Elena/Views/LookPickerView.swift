import SwiftUI

/// Full-screen "Shuffle her look" for Discover (the web's LookPicker): a live preview on top built
/// from the picked stickers, and big illustrated tiles for each option.
struct FiltersView: View {
    let initial: [PersonaKey: String]
    let onClose: () -> Void
    let onDeal: ([PersonaKey: String]) -> Void
    @State private var f: [PersonaKey: String] = [:]
    @State private var spin = 0.0
    /// The preview's head shows the face option tapped last (hair, ethnicity or personality).
    @State private var lastFace: PersonaKey?

    var body: some View {
        VStack(spacing: 0) {
            header
            hero.padding(.horizontal, 16).padding(.bottom, 10)
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    section(.age) {
                        row(.age) { o in
                            VStack(spacing: 4) {
                                if let o {
                                    Text(o.label).font(.system(size: 19, weight: .heavy))
                                    Text("years").font(.system(size: 11, weight: .semibold)).foregroundStyle(Light.sub)
                                } else {
                                    Text("🎲").font(.system(size: 22))
                                    Text("Any").font(.system(size: 11, weight: .semibold)).foregroundStyle(Light.sub)
                                }
                            }
                            .frame(width: 76, height: 68)
                        }
                    }
                    stickerRow(.hairColor, width: 88, height: 118, size: 72)
                    stickerRow(.ethnicity, width: 88, height: 118, size: 72)
                    stickerRow(.body, width: 92, height: 136, size: 92)
                    section(.personality) {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                            ForEach([nil] + PersonaKey.personality.options.map { Optional($0) }, id: \.self) { o in
                                tile(.personality, o) {
                                    VStack(spacing: 6) {
                                        LookSticker(key: .personality, id: o?.id).frame(width: 68, height: 68)
                                        Text(o?.label ?? "Any").font(.system(size: 12.5, weight: .bold))
                                            .multilineTextAlignment(.center).lineLimit(2)
                                    }
                                    .padding(.horizontal, 6).frame(maxWidth: .infinity).frame(height: 118)
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                    }
                }
                .padding(.top, 6).padding(.bottom, 12)
            }
        }
        // Always on screen, under the scrolling options.
        .safeAreaInset(edge: .bottom) {
            Button("See 12 new matches") { onDeal(f) }.buttonStyle(PillButton(bg: Light.purple, fg: .white))
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 6)
                .background(Light.bg)
        }
        .foregroundStyle(Light.ink)
        .background(Light.bg.ignoresSafeArea())
        .onAppear { f = initial }
    }

    private var header: some View {
        HStack(spacing: 12) {
            Button(action: onClose) {
                Image(systemName: "chevron.left").font(.system(size: 18, weight: .bold)).foregroundStyle(Light.ink)
                    .frame(width: 44, height: 44).background(.white, in: Circle())
                    .shadow(color: .black.opacity(0.06), radius: 4, y: 2)
            }
            .buttonStyle(.plain).accessibilityLabel("Back")
            Text("Shuffle her look").font(.system(size: 17, weight: .heavy)).frame(maxWidth: .infinity)
            Button {
                withAnimation(.spring(duration: 0.4)) { f = [:]; lastFace = nil }
                withAnimation(.easeInOut(duration: 0.5)) { spin += 360 }
            } label: {
                Image(systemName: "shuffle").font(.system(size: 17, weight: .bold)).foregroundStyle(Light.purple)
                    .rotationEffect(.degrees(spin))
                    .frame(width: 44, height: 44).background(.white, in: Circle())
                    .shadow(color: .black.opacity(0.06), radius: 4, y: 2)
            }
            .buttonStyle(.plain).accessibilityLabel("All random")
        }
        .padding(.horizontal, 16).padding(.top, 6).padding(.bottom, 10)
    }

    /// Live preview: changes as you pick.
    private var hero: some View {
        let summary = [PersonaKey.age, .hairColor, .body, .personality, .ethnicity]
            .compactMap { k in f[k].flatMap { id in k.options.first { $0.id == id }?.label } }
            .joined(separator: " · ")
        return HStack(spacing: 16) {
            // Her body, with the picked face on top as her head.
            ZStack(alignment: .topLeading) {
                LookSticker(key: .body, id: f[.body]).frame(width: 104, height: 104).offset(x: 4, y: 50)
                    .id("b\(f[.body] ?? "")").transition(.scale(scale: 0.6).combined(with: .opacity))
                LookSticker(key: faceKey, id: f[faceKey]).frame(width: 64, height: 64).offset(x: 24, y: 6)
                    .id("f\(faceKey.rawValue)\(f[faceKey] ?? "")").transition(.scale(scale: 0.6).combined(with: .opacity))
            }
            .frame(width: 112, height: 156, alignment: .topLeading)
            .background(.white.opacity(0.15), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            VStack(alignment: .leading, spacing: 6) {
                Text(summary.isEmpty ? "Total surprise" : "Your type").font(.system(size: 20, weight: .heavy))
                Text(summary.isEmpty ? "Tap below to pick, or leave it all on Any." : summary)
                    .font(.system(size: 13)).foregroundStyle(.white.opacity(0.85))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16).padding(.vertical, 12)
        .background(LinearGradient(colors: [Light.purple, Light.pink], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: Light.purple.opacity(0.28), radius: 14, y: 10)
    }

    /// The face option tapped last, else her hair, else her personality, else her ethnicity.
    private var faceKey: PersonaKey {
        if let k = lastFace, f[k] != nil { return k }
        return f[.hairColor] != nil ? .hairColor : f[.personality] != nil ? .personality : .ethnicity
    }

    private func stickerRow(_ key: PersonaKey, width: CGFloat, height: CGFloat, size: CGFloat) -> some View {
        section(key) {
            row(key) { o in
                VStack(spacing: 6) {
                    LookSticker(key: key, id: o?.id).frame(width: size, height: size)
                    Text(o?.label ?? "Any").font(.system(size: 12.5, weight: .bold))
                        .multilineTextAlignment(.center).lineLimit(2)
                }
                .padding(.horizontal, 4).frame(width: width, height: height)
            }
        }
    }

    private func section<C: View>(_ key: PersonaKey, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(key.label.uppercased()).font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.sub)
                .padding(.horizontal, 16)
            content()
        }
    }

    /// A row that scrolls sideways, so every option stays one tap away.
    private func row<C: View>(_ key: PersonaKey, @ViewBuilder _ content: @escaping (PersonaOption?) -> C) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach([nil] + key.options.map { Optional($0) }, id: \.self) { o in
                    tile(key, o) { content(o) }
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 4)
        }
    }

    private func tile<C: View>(_ key: PersonaKey, _ o: PersonaOption?, @ViewBuilder _ content: () -> C) -> some View {
        let on = (f[key] ?? "") == (o?.id ?? "")
        return Button {
            withAnimation(.spring(duration: 0.35)) {
                f[key] = o?.id
                if [PersonaKey.hairColor, .ethnicity, .personality].contains(key) { lastFace = o == nil ? nil : key }
            }
        } label: {
            content()
                .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(on ? Light.purple : .clear, lineWidth: 2.5))
                .overlay(alignment: .topTrailing) {
                    if on {
                        Image(systemName: "checkmark").font(.system(size: 10, weight: .black)).foregroundStyle(.white)
                            .frame(width: 20, height: 20).background(Light.purple, in: Circle()).padding(6)
                            .transition(.scale.combined(with: .opacity))
                    }
                }
                .shadow(color: on ? Light.purple.opacity(0.22) : Color(hex: 0x28145A).opacity(0.06), radius: on ? 8 : 4, y: on ? 6 : 2)
        }
        .buttonStyle(PressScale())
        .accessibilityLabel(o?.label ?? "Any")
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

private struct PressScale: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.scaleEffect(configuration.isPressed ? 0.95 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// Illustrated sticker for an option (Resources/Look/look-<key>-<id>.png); nil is Any.
struct LookSticker: View {
    let key: PersonaKey
    let id: String?

    var body: some View {
        if let img = UIImage(named: "look-\(key.rawValue)-\(id ?? "any")") {
            Image(uiImage: img).resizable().scaledToFit()
                .shadow(color: Color(hex: 0x28145A).opacity(0.18), radius: 3, y: 3)
        } else {
            Color.clear
        }
    }
}
