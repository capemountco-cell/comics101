import SwiftUI

@main
struct ElenaApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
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

enum Route: Equatable { case tabs, chat, unlock }

/// Age gate first (/welcome), then Discover and its tabs; a chat opens over them, and the
/// pattern login (/unlock) from the chat.
struct RootView: View {
    @Environment(AppModel.self) private var model
    @AppStorage("elena.adult") private var adult = ""
    @State private var route: Route = .tabs
    @State private var tab: MainTab = .discover

    var body: some View {
        ZStack {
            (lightScreen ? Light.bg : Theme.background).ignoresSafeArea()
            if adult.isEmpty {
                WelcomeView {
                    adult = ISO8601DateFormatter().string(from: Date())
                    Notifier.requestPermission()
                }
                .transition(.opacity)
            } else if route == .unlock {
                UnlockView(onDone: { route = .chat })
                    .transition(.opacity)
            } else if route == .tabs {
                MainTabs(tab: $tab, onOpenChat: { route = .chat })
                    .transition(.opacity)
            } else {
                NavigationStack {
                    ChatView(onLogin: { route = .unlock }, onBack: { tab = .chats; route = .tabs })
                }
                .transition(.opacity)
            }
        }
        .preferredColorScheme(lightScreen && !adult.isEmpty ? .light : .dark)
        .animation(.easeOut(duration: 0.25), value: adult.isEmpty)
        .animation(.easeOut(duration: 0.25), value: route)
    }

    /// Discover, its tabs (Customize included) and the chat use the light look; the rest is still dark.
    private var lightScreen: Bool { route == .chat || route == .tabs }
}
