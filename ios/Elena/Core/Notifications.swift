import Foundation
import UIKit
import UserNotifications

/// Her texts and photos as notifications when the app isn't on screen. These are local
/// notifications (no push server or Apple push key needed): they're posted on the phone as her
/// replies arrive, with the photo attached when she sends one.
enum Notifier {
    static func requestPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    }

    /// The text a notification shows for one of her messages, or nil for lines that aren't texts.
    static func body(for text: String, hasImage: Bool) -> String? {
        if hasImage { return "sent you a photo 📷" }
        if text.hasPrefix("📞") { return nil }
        if text.hasPrefix("[voice note]") { return "sent you a voice note 🎤" }
        if text.hasPrefix("[photo") { return "sent you a photo 📷" }
        return text
    }

    @MainActor
    static func herMessage(name: String, text: String, image: Data?) {
        guard UIApplication.shared.applicationState != .active,
            let body = body(for: text, hasImage: image != nil)
        else { return }
        post(title: name, body: body, image: image)
    }

    static func post(title: String, body: String, image: Data?, id: String = UUID().uuidString, trigger: UNNotificationTrigger? = nil) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.threadIdentifier = "elena"
        if let image, let attachment = attachment(image) { content.attachments = [attachment] }
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    private static func attachment(_ data: Data) -> UNNotificationAttachment? {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).jpg")
        guard (try? data.write(to: url)) != nil else { return nil }
        return try? UNNotificationAttachment(identifier: "photo", url: url, options: nil)
    }
}

/// Her check-ins: when the user breaks their usual chatting pattern she texts them. Scheduled as a
/// local notification when the app goes to the background; if it came due, the same text is
/// added to the chat when the app opens.
@MainActor
enum CheckIns {
    static let notificationId = "elena.checkin"
    private static let pendingKey = "elena.checkin.pending"
    private static let recentKey = "elena.checkin.recent"

    struct Pending: Codable, Equatable {
        var at: Double
        var text: String
        var vault: String
    }

    static var pending: Pending? {
        get {
            UserDefaults.standard.data(forKey: pendingKey).flatMap { try? JSONDecoder().decode(Pending.self, from: $0) }
        }
        set {
            if let v = newValue, let d = try? JSONEncoder().encode(v) { UserDefaults.standard.set(d, forKey: pendingKey) }
            else { UserDefaults.standard.removeObject(forKey: pendingKey) }
        }
    }

    /// The user wrote: whatever check-in was planned is no longer needed.
    static func userSent() {
        pending = nil
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [notificationId])
    }

    /// Plans her next check-in from when the user usually chats (called when the app leaves the screen).
    static func schedule(for model: AppModel, now: Date = Date()) {
        guard let vault = model.vault else { return }
        let times = model.messages.filter { $0.role == .user && $0.createdAt > 0 }.map(\.date)
        guard let at = CheckInPlanner().nextCheckIn(messageTimes: times), at > now, let last = times.max() else { return }
        let recent = UserDefaults.standard.stringArray(forKey: recentKey) ?? []
        let text = CheckInLines.line(name: model.userName, since: at.timeIntervalSince(last), at: at, avoiding: recent)
        pending = Pending(at: Clock.ms(at), text: text, vault: vault.id)
        UserDefaults.standard.set(Array((recent + [text]).suffix(6)), forKey: recentKey)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: at.timeIntervalSince(now), repeats: false)
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [notificationId])
        Notifier.post(title: model.herName, body: text, image: nil, id: notificationId, trigger: trigger)
    }

    /// When the app opens: a check-in that came due goes into the chat; one that didn't is
    /// cancelled (it's planned again when the app leaves the screen).
    static func deliverDue(into model: AppModel, now: Date = Date()) {
        guard let p = pending, let vault = model.vault, p.vault == vault.id else { return }
        if p.at <= Clock.ms(now) {
            model.insertCheckIn(p.text, at: p.at)
        }
        pending = nil
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [notificationId])
    }
}

extension AppModel {
    /// Adds her check-in text to the chat at the time she sent it.
    func insertCheckIn(_ text: String, at: Double) {
        guard let vault else { return }
        let last = vault.contents.messages.last?.createdAt ?? 0
        let m = StoredMessage(id: UUID().uuidString.lowercased(), role: .assistant, content: text, createdAt: max(at, last + 1))
        vault.update { $0.messages.append(m) }
        refreshContents()
    }
}
