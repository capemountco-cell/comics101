import SwiftUI

/// Design tokens from the "Chat with Elena" reference designs (dark dashboard look).
enum Theme {
    static let background = Color(hex: 0xEEEDF6)
    static let card = Color(hex: 0xF4F3FA)
    static let button = Color(hex: 0xFFFFFF)
    static let border = Color(hex: 0xE4E1F0)
    static let composerBorder = Color(hex: 0xE4E1F0)
    static let divider = Color(hex: 0xECEAF4)
    static let text = Color(hex: 0x111111)
    static let secondaryText = Color(hex: 0x3D3950)
    static let muted = Color(hex: 0x5B5670)
    static let meta = Color(hex: 0x8A86A0)
    static let faint = Color(hex: 0xB9B6C6)
    static let green = Color(hex: 0x1E9E62)
    static let greenTint = Color(hex: 0xE6F6EE)
    static let yellow = Color(hex: 0xB26A00)
    static let blue = Color(hex: 0x2F8CF0)
    static let brandLight = Color(hex: 0x3AAEF6)
    static let brand = Color(hex: 0x007ED3)
    static let red = Color(hex: 0xE0245E)
    static let sheet = Color(hex: 0xFFFFFF)
    static let chipBorder = Color(hex: 0xE4E1F0)
    static let gold = Color(hex: 0xB8860B)
    static let unread = Color(hex: 0x007ED3)
    static let errorText = Color(hex: 0xC8264F)
    static let avatarFallback = Color(hex: 0x5A4034)
    static let ink = Color(hex: 0x0E0E0F)

    /// The monospaced "meta" type (JetBrains Mono in the designs; SF Mono on iOS).
    static func mono(_ size: CGFloat = 11) -> Font { .system(size: size, design: .monospaced) }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

/// The 44 pt square icon button with a hairline border used in headers.
struct IconButton: View {
    let systemName: String
    var tint: Color = Theme.muted
    var label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(tint)
                .frame(width: 44, height: 44)
                .background(Theme.button, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(Theme.border, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// A small coloured dot used as an accent in chips and lists.
struct Dot: View {
    let color: Color
    var size: CGFloat = 7
    var body: some View { Circle().fill(color).frame(width: size, height: size) }
}

/// Press feedback like the web's active:scale.
struct PressStyle: ButtonStyle {
    var scale: CGFloat = 0.97
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// The white pill toast near the top of the chat.
struct ToastView: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.black)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.white, in: Capsule())
            .shadow(color: Color(hex: 0x28145A).opacity(0.15), radius: 12, y: 6)
    }
}

/// The bottom sheet used across the app (GlassSheet): white card, rounded top,
/// grab handle and a close button.
struct GlassSheet<Content: View>: View {
    let onClose: () -> Void
    @ViewBuilder var content: Content

    var body: some View {
        ZStack(alignment: .topTrailing) {
            VStack(alignment: .leading, spacing: 16) {
                Capsule().fill(Color(hex: 0xD9D5E8)).frame(width: 40, height: 4)
                    .frame(maxWidth: .infinity)
                content
            }
            .padding(.horizontal, 24)
            .padding(.top, 12)
            .padding(.bottom, 24)
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.muted)
                    .frame(width: 44, height: 44)
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
            }
            .buttonStyle(PressStyle(scale: 0.94))
            .padding(16)
            .accessibilityLabel("Close")
        }
        .background(Theme.sheet)
        .foregroundStyle(Theme.text)
        .environment(\.colorScheme, .light)
        .presentationBackground(Theme.sheet)
        .presentationCornerRadius(24)
        .presentationDragIndicator(.hidden)
    }
}

extension View {
    /// The web's GlassSheet as a native sheet sized to its content.
    func glassSheet<Content: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> Content) -> some View {
        sheet(isPresented: isPresented) {
            SizedSheet { GlassSheet(onClose: { isPresented.wrappedValue = false }, content: content) }
        }
    }
}

/// Sizes a sheet to its content (up to 88% of the screen), scrolling when taller.
struct SizedSheet<Content: View>: View {
    @ViewBuilder var content: Content
    @State private var height: CGFloat = 300

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                content
                    .background(GeometryReader { inner in
                        Color.clear.onAppear { height = inner.size.height }
                            .onChange(of: inner.size.height) { _, h in height = h }
                    })
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(width: geo.size.width)
        }
        .presentationDetents([.height(min(height, UIScreen.main.bounds.height * 0.88))])
    }
}

/// Primary (blue) and secondary (soft) buttons.
struct PrimaryButton: View {
    let title: String
    var icon: String?
    var height: CGFloat = 54
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon).font(.system(size: 16, weight: .semibold)) }
                Text(title).font(.system(size: 16, weight: .semibold))
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(Theme.brand, in: Capsule())
            .opacity(enabled ? 1 : 0.4)
        }
        .buttonStyle(PressStyle())
        .disabled(!enabled)
    }
}

struct SecondaryButton: View {
    let title: String
    var icon: String?
    var height: CGFloat = 54
    var tint: Color = Theme.text
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon).font(.system(size: 16, weight: .semibold)) }
                Text(title).font(.system(size: 16, weight: .semibold))
            }
            .foregroundStyle(tint)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(Theme.card, in: Capsule())
            .overlay(Capsule().stroke(Theme.chipBorder))
        }
        .buttonStyle(PressStyle())
    }
}

/// The gold coin badge.
struct CoinBadge: View {
    var size: CGFloat = 56
    var body: some View {
        Image(systemName: "circle.circle.fill")
            .font(.system(size: size * 0.42))
            .foregroundStyle(Theme.gold)
            .frame(width: size, height: size)
            .background(Color(hex: 0xFBF3DC), in: RoundedRectangle(cornerRadius: size * 0.29))
            .overlay(RoundedRectangle(cornerRadius: size * 0.29).stroke(Color(hex: 0xEADBAE)))
    }
}

/// Avatar: her picture or her initial.
struct Avatar: View {
    let image: UIImage?
    let name: String
    var size: CGFloat = 46
    var circle = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: circle ? size / 2 : 12, style: .continuous)
        ZStack {
            Theme.avatarFallback
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Text(String(name.prefix(1))).font(.system(size: size * 0.35, weight: .semibold)).foregroundStyle(.white)
            }
        }
        .frame(width: size, height: size)
        .clipShape(shape)
    }
}

enum Bundled {
    static func image(_ name: String) -> UIImage? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "jpg") else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}
