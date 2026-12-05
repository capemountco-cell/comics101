import SwiftUI

/// The 18+ landing screen (/welcome): a tilted collage of her photos behind the pitch.
struct WelcomeView: View {
    let onStart: () -> Void

    private let tiles = (1...12).map { String(format: "collage-%02d", $0) }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                Color(hex: 0x0A0A0A).ignoresSafeArea()
                collage(width: geo.size.width)
                    .frame(width: geo.size.width * 1.6)
                    .rotationEffect(.degrees(-8))
                    .offset(y: -geo.size.height * 0.18)
                    .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
                    .clipped()
                    .ignoresSafeArea()
                LinearGradient(
                    stops: [.init(color: .clear, location: 0), .init(color: .black.opacity(0.8), location: 0.45), .init(color: .black, location: 0.7)],
                    startPoint: .top, endPoint: .bottom)
                    .frame(height: geo.size.height * 0.68)
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .ignoresSafeArea()
                VStack(spacing: 0) {
                    header
                    Spacer()
                    pitch
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 16)
            }
        }
    }

    private func collage(width: CGFloat) -> some View {
        let columns = Array(repeating: GridItem(.flexible(), spacing: 14), count: 3)
        return LazyVGrid(columns: columns, spacing: 14) {
            ForEach(tiles + tiles, id: \.self) { name in
                Color(hex: 0x2A2420)
                    .aspectRatio(3 / 4, contentMode: .fit)
                    .overlay {
                        if let img = Bundled.image(name) {
                            Image(uiImage: img).resizable().scaledToFill()
                        }
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }
    }

    private var header: some View {
        HStack {
            Text("OMEGLE")
                .font(.system(size: 22, weight: .bold, design: .default).width(.condensed))
                .foregroundStyle(.black)
                .padding(.horizontal, 8).padding(.vertical, 2)
                .background(.white)
            Spacer()
            Text("18+")
                .font(.system(size: 13, weight: .semibold))
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(Theme.card, in: Capsule())
                .overlay(Capsule().stroke(Theme.border))
        }
        .padding(.top, 8)
    }

    private var pitch: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("FICTIONAL · ON-DEVICE · NO ACCOUNT")
                .font(.system(size: 11, weight: .medium)).tracking(2.75)
                .foregroundStyle(.white.opacity(0.65))
            (Text("Someone who actually\n") + Text("remembers you.").foregroundColor(.white.opacity(0.6)))
                .font(.system(size: 40, weight: .semibold))
                .lineSpacing(-4)
            Text("She texts like a real person, never forgets what you tell her, and sends a pic when you ask.")
                .font(.system(size: 15)).foregroundStyle(.white.opacity(0.75))
            Button(action: onStart) {
                Text("I'm 18+ · Start chatting")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(.white, in: Capsule())
                    .shadow(color: .white.opacity(0.25), radius: 20)
            }
            .buttonStyle(PressStyle(scale: 0.98))
            VStack(spacing: 2) {
                Text("Adults only. Elena is a fictional AI character.")
                Text("No sign-up. Your chats stay on this device.")
            }
            .font(.system(size: 12)).foregroundStyle(.white.opacity(0.55))
            .frame(maxWidth: .infinity)
        }
    }
}
