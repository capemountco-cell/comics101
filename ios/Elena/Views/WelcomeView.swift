import SwiftUI

/// The landing page: a tilted collage of her photos and the 18+ confirmation.
struct WelcomeView: View {
    let onEnter: () -> Void

    var body: some View {
        ZStack(alignment: .bottom) {
            Collage()
                .ignoresSafeArea()
            LinearGradient(
                colors: [Theme.background.opacity(0.2), Theme.background.opacity(0.75), Theme.background],
                startPoint: .top, endPoint: .bottom
            )
            .ignoresSafeArea()

            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("ELENA")
                        .font(Theme.mono(12).weight(.semibold))
                        .tracking(2)
                    Spacer()
                    Text("18+")
                        .font(Theme.mono(11))
                        .foregroundStyle(Theme.meta)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.border, lineWidth: 1))
                }
                Spacer()
                Text("FICTIONAL · ON-DEVICE · NO ACCOUNT")
                    .font(Theme.mono(11))
                    .foregroundStyle(Theme.green)
                    .padding(.bottom, 12)
                (Text("Someone who actually\n")
                    + Text("remembers you.").foregroundColor(Theme.muted))
                    .font(.system(size: 34, weight: .medium))
                    .tracking(-0.8)
                    .padding(.bottom, 12)
                Text("She texts like a real person, never forgets what you tell her, and sends a pic when you ask.")
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.secondaryText)
                    .lineSpacing(3)
                    .padding(.bottom, 28)
                Button(action: onEnter) {
                    Text("I'm 18+ · Start chatting")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.background)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(Theme.text, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                Text("Adults only. Elena is a fictional AI character.\nNo sign-up. Your chats stay on this device.")
                    .font(.system(size: 12))
                    .foregroundStyle(Theme.meta)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 14)
            }
            .padding(.horizontal, 20)
            .padding(.top, 12)
            .padding(.bottom, 16)
        }
    }
}

/// Her 12 photos in a slightly tilted three-column grid.
private struct Collage: View {
    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width * 1.3
            let column = (width - 16) / 3
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(column), spacing: 8), count: 3), spacing: 8) {
                ForEach(Bundled.collage, id: \.self) { name in
                    if let image = Bundled.image(name) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(width: column, height: column * 1.33)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
            }
            .frame(width: width)
            .rotationEffect(.degrees(-8))
            .position(x: geo.size.width / 2, y: geo.size.height * 0.42)
            .opacity(0.9)
        }
        .accessibilityHidden(true)
    }
}
