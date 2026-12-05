import SwiftUI

/// Design tokens from the "Chat with Elena" reference designs (dark dashboard look).
enum Theme {
    static let background = Color(hex: 0x0E0E0F)
    static let card = Color(hex: 0x171718)
    static let button = Color(hex: 0x161617)
    static let border = Color(hex: 0x262628)
    static let composerBorder = Color(hex: 0x2A2A2D)
    static let divider = Color(hex: 0x222224)
    static let text = Color(hex: 0xEDEDED)
    static let secondaryText = Color(hex: 0xC7C7CC)
    static let muted = Color(hex: 0xA1A1A6)
    static let meta = Color(hex: 0x8A8A90)
    static let faint = Color(hex: 0x6B6B70)
    static let green = Color(hex: 0x5FD39A)
    static let greenTint = Color(hex: 0x1F2A22)
    static let yellow = Color(hex: 0xF5C451)
    static let blue = Color(hex: 0x6EA8FE)
    static let pink = Color(hex: 0xF07FB3)
    static let purple = Color(hex: 0xA78BFA)
    static let red = Color(hex: 0xE5484D)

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
