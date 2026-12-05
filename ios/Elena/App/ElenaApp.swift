import SwiftUI

@main
struct ElenaApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .preferredColorScheme(.dark)
                .tint(Theme.text)
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background:
                CheckIns.schedule(for: model)
            case .active:
                guard model.ready else { return }
                CheckIns.deliverDue(into: model)
                model.deliverVoicemails()
                if !model.coinBlocked { Task { await model.resumePhoto() } }
            default:
                break
            }
        }
    }
}

enum Route: Equatable { case chat, unlock }

/// Age gate first (/welcome), then the chat (/) or the pattern login (/unlock).
struct RootView: View {
    @Environment(AppModel.self) private var model
    @AppStorage("elena.adult") private var adult = ""
    @State private var route: Route = .chat

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            if adult.isEmpty {
                WelcomeView {
                    adult = ISO8601DateFormatter().string(from: Date())
                    Notifier.requestPermission()
                }
                .transition(.opacity)
            } else if route == .unlock {
                UnlockView(onDone: { route = .chat })
                    .transition(.opacity)
            } else {
                NavigationStack {
                    ChatView(onLogin: { route = .unlock })
                }
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: adult.isEmpty)
        .animation(.easeOut(duration: 0.25), value: route)
    }
}
