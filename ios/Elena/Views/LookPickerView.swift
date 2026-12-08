import SwiftUI

/// Full-screen "Shuffle her look" for Discover (the web's LookPicker): a live figure on top that
/// changes with each pick, and big tappable tiles instead of plain chips.
struct FiltersView: View {
    let initial: [PersonaKey: String]
    let onClose: () -> Void
    let onDeal: ([PersonaKey: String]) -> Void
    @State private var f: [PersonaKey: String] = [:]
    @State private var spin = 0.0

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
                    section(.hairColor) {
                        row(.hairColor) { o in
                            VStack(spacing: 6) {
                                Circle().fill(o.map { AnyShapeStyle(LookArt.hairGradient($0.id)) } ?? AnyShapeStyle(LookArt.anyHair))
                                    .frame(width: 44, height: 44)
                                Text(o?.label ?? "Any").font(.system(size: 12.5, weight: .bold))
                                    .multilineTextAlignment(.center).lineLimit(2)
                            }
                            .padding(.horizontal, 4).frame(width: 84, height: 96)
                        }
                    }
                    section(.body) {
                        row(.body) { o in
                            VStack(spacing: 6) {
                                LookFigure(shape: o?.id, hair: f[.hairColor]).frame(height: 84)
                                Text(o?.label ?? "Any").font(.system(size: 12.5, weight: .bold))
                                    .multilineTextAlignment(.center).lineLimit(2)
                            }
                            .padding(.horizontal, 4).frame(width: 86, height: 128)
                        }
                    }
                    section(.personality) {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                            ForEach([nil] + PersonaKey.personality.options.map { Optional($0) }, id: \.self) { o in
                                tile(.personality, o) {
                                    VStack(spacing: 6) {
                                        Text(o.map { LookArt.emoji[$0.id] ?? "✨" } ?? "🎲").font(.system(size: 28))
                                        Text(o?.label ?? "Any").font(.system(size: 12.5, weight: .bold))
                                            .multilineTextAlignment(.center).lineLimit(2)
                                    }
                                    .padding(.horizontal, 6).frame(maxWidth: .infinity).frame(height: 92)
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                    }
                    section(.ethnicity) {
                        FlowChips(options: [("", "Any")] + PersonaKey.ethnicity.options.map { ($0.id, $0.label) },
                                  selected: f[.ethnicity] ?? "") { id in
                            withAnimation(.spring(duration: 0.3)) { f[.ethnicity] = id.isEmpty ? nil : id }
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
                withAnimation(.spring(duration: 0.4)) { f = [:] }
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
            LookFigure(shape: f[.body], hair: f[.hairColor])
                .frame(height: 148).frame(width: 88, height: 160)
                .background(.white.opacity(0.15), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            VStack(alignment: .leading, spacing: 6) {
                Text(f[.personality].flatMap { LookArt.emoji[$0] } ?? "🎲").font(.system(size: 38))
                    .contentTransition(.opacity)
                Text(summary.isEmpty ? "Total surprise" : "Your type").font(.system(size: 20, weight: .heavy))
                Text(summary.isEmpty ? "Tap below to pick, or leave it all on Any." : summary)
                    .font(.system(size: 13)).foregroundStyle(.white.opacity(0.85))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 20).padding(.vertical, 12)
        .background(LinearGradient(colors: [Light.purple, Light.pink], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: Light.purple.opacity(0.28), radius: 14, y: 10)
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
            withAnimation(.spring(duration: 0.35)) { f[key] = o?.id }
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

enum LookArt {
    static let emoji: [String: String] = ["flirty": "😏", "sweet": "🥰", "bold": "😎", "shy": "🙈", "witty": "😜"]

    static let hair: [String: (UInt32, UInt32)] = [
        "honey-blonde": (0xE9C27A, 0xB98A3E), "platinum": (0xF4EEDC, 0xCFC6AE), "brunette": (0x7A4B2A, 0x4A2B17),
        "black": (0x2A2430, 0x0E0B12), "auburn": (0xA2402A, 0x6B2416), "copper": (0xE07A3A, 0xA9481C),
        "balayage": (0xD8A863, 0x5A3420),
    ]

    static func hairGradient(_ id: String?) -> LinearGradient {
        let (a, b) = id.flatMap { hair[$0] } ?? (0xCFC8E6, 0xA99FCF)
        return LinearGradient(colors: [Color(hex: a), Color(hex: b)], startPoint: .top, endPoint: .bottom)
    }

    static let anyHair = AngularGradient(
        colors: ([0xE9C27A, 0xA2402A, 0x2A2430, 0xF4EEDC, 0xE07A3A, 0x7A4B2A, 0xE9C27A] as [UInt32]).map { Color(hex: $0) },
        center: .center)

    /// Half-widths (shoulder, bust, waist, hip) of the figure for each body type.
    static let shapes: [String: [CGFloat]] = [
        "any": [28, 28, 21, 30], "hourglass": [29, 33, 17, 36], "voluptuous": [32, 37, 27, 39],
        "athletic": [32, 28, 23, 27], "slim": [24, 22, 16, 23], "thick": [29, 30, 25, 42],
    ]
}

/// A simple figure (viewBox 120×260) whose outline eases between body types.
struct LookFigure: View {
    let shape: String?
    let hair: String?

    var body: some View {
        let skin = LinearGradient(colors: [.white, Color(hex: 0xDCD6EE)], startPoint: .topLeading, endPoint: .bottomTrailing)
        let line = Color(hex: 0xCFC8E6)
        let v = LookArt.shapes[shape ?? "any"] ?? LookArt.shapes["any"]!
        return GeometryReader { g in
            let k = g.size.height / 260
            ZStack(alignment: .topLeading) {
                FigurePath.hair.scale(k, anchor: .topLeading).fill(LookArt.hairGradient(hair))
                BodyOutline(s: v[0], b: v[1], w: v[2], h: v[3]).fill(skin).shadow(color: line, radius: 0.5)
                Circle().fill(skin).overlay(Circle().stroke(line, lineWidth: 1))
                    .frame(width: 30 * k, height: 30 * k).offset(x: 45 * k, y: 19 * k)
                FigurePath.fringe.scale(k, anchor: .topLeading).fill(LookArt.hairGradient(hair))
            }
            .frame(width: 120 * k, height: g.size.height)
            .frame(maxWidth: .infinity)
        }
        .aspectRatio(120 / 260, contentMode: .fit)
        .animation(.easeOut(duration: 0.32), value: shape)
        .animation(.easeOut(duration: 0.3), value: hair)
    }
}

private enum FigurePath {
    static var hair: Path {
        var p = Path()
        p.move(to: CGPoint(x: 39, y: 36))
        p.addCurve(to: CGPoint(x: 81, y: 36), control1: CGPoint(x: 37, y: 8), control2: CGPoint(x: 83, y: 8))
        p.addLine(to: CGPoint(x: 85, y: 104))
        p.addQuadCurve(to: CGPoint(x: 35, y: 104), control: CGPoint(x: 60, y: 113))
        p.closeSubpath()
        return p
    }

    static var fringe: Path {
        var p = Path()
        p.move(to: CGPoint(x: 44, y: 34))
        p.addCurve(to: CGPoint(x: 76, y: 34), control1: CGPoint(x: 43, y: 14), control2: CGPoint(x: 77, y: 14))
        p.addCurve(to: CGPoint(x: 44, y: 34), control1: CGPoint(x: 70, y: 24), control2: CGPoint(x: 52, y: 23))
        p.closeSubpath()
        return p
    }
}

/// The body's outline, drawn in the 120×260 box and scaled to fit; animatable between shapes.
struct BodyOutline: Shape {
    var s: CGFloat, b: CGFloat, w: CGFloat, h: CGFloat

    var animatableData: AnimatablePair<AnimatablePair<CGFloat, CGFloat>, AnimatablePair<CGFloat, CGFloat>> {
        get { AnimatablePair(AnimatablePair(s, b), AnimatablePair(w, h)) }
        set { s = newValue.first.first; b = newValue.first.second; w = newValue.second.first; h = newValue.second.second }
    }

    func path(in rect: CGRect) -> Path {
        let k = rect.height / 260
        func pt(_ dx: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: (60 + dx) * k, y: y * k) }
        var p = Path()
        for dir: CGFloat in [-1, 1] {
            let x = { (d: CGFloat) in dir * d }
            var side = Path()
            side.move(to: pt(x(5), 52))
            side.addLine(to: pt(x(5), 60))
            side.addCurve(to: pt(x(s), 74), control1: pt(x(13), 62), control2: pt(x(s), 62))
            side.addCurve(to: pt(x(b), 96), control1: pt(x(s), 84), control2: pt(x(b), 86))
            side.addCurve(to: pt(x(w), 124), control1: pt(x(b), 108), control2: pt(x(w), 112))
            side.addCurve(to: pt(x(h), 154), control1: pt(x(w), 136), control2: pt(x(h), 140))
            side.addCurve(to: pt(x(h * 0.42), 250), control1: pt(x(h), 182), control2: pt(x(h * 0.55), 212))
            side.addLine(to: pt(x(4), 250))
            side.addLine(to: pt(x(2.5), 174))
            side.addLine(to: pt(0, 174))
            side.addLine(to: pt(0, 52))
            side.closeSubpath()
            p.addPath(side)
        }
        return p
    }
}
