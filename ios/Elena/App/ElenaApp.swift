import SwiftData
import SwiftUI

@main
struct ElenaApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
                .preferredColorScheme(.dark)
                .tint(Theme.text)
        }
        .modelContainer(for: [Message.self, Memory.self])
    }
}

/// The 18+ gate first, then the chat.
struct RootView: View {
    @AppStorage("ageConfirmed") private var ageConfirmed = false

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            if ageConfirmed {
                ChatView()
                    .transition(.opacity)
            } else {
                WelcomeView { withAnimation(.easeOut(duration: 0.25)) { ageConfirmed = true } }
                    .transition(.opacity)
            }
        }
    }
}
