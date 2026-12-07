import SwiftUI

/// The 18+ landing screen (/welcome): her portrait full screen, fading to black behind the button.
struct WelcomeView: View {
    let onStart: () -> Void

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                Color.black.ignoresSafeArea()
                if let img = UIImage(named: "ref-3") {
                    Image(uiImage: img).resizable().scaledToFill()
                        .frame(width: geo.size.width, height: geo.size.height + geo.safeAreaInsets.top + geo.safeAreaInsets.bottom)
                        .clipped()
                        .ignoresSafeArea()
                }
                LinearGradient(
                    stops: [.init(color: .clear, location: 0), .init(color: .black.opacity(0.7), location: 0.5), .init(color: .black, location: 0.75)],
                    startPoint: .top, endPoint: .bottom)
                    .frame(height: geo.size.height * 0.55)
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .ignoresSafeArea()
                cta
                    .padding(.horizontal, 24)
                    .padding(.bottom, 16)
            }
        }
    }

    private var cta: some View {
        VStack(spacing: 16) {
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
