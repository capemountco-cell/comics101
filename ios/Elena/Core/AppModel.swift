import Foundation
import Observation
import SwiftUI
import UIKit

/// A value for a JSON body: the string, or null.
func orNull(_ s: String?) -> Any { s.map { $0 as Any } ?? NSNull() }

struct Toast: Equatable, Identifiable {
    let id = UUID()
    let text: String
}

enum Retry: Equatable {
    case text(String)
    case photo
}

/// The whole app's state and behaviour: the native counterpart of the web's chat page
/// (src/routes/index.tsx) and its device store (src/lib/device.ts).
@MainActor
@Observable
final class AppModel {
    // Storage
    private(set) var vault: Vault?
    private(set) var contents = VaultContents()
    var unreadable = false
    var storageError: String?
    var ready = false
    private let mediaCache = NSCache<NSString, UIImage>()

    // Chat state
    var sending = false
    var draft = ""
    var photoPending = false
    var progress: PhotoProgressState?
    var progressLabel: String?
    var error: String?
    var retry: Retry?
    var photoConfirm = false
    var ordering = false
    var coinBlocked = false
    /// The locked photo being unlocked, and one waiting for a purchase to finish.
    var unlocking: String?
    private var unlockAfterPurchase: String?
    var toast: Toast?
    var readyAt: Date?

    // Wallet
    var wallet = WalletInfo()
    var walletPrompt: WalletPrompt?
    var checkoutURL: URL?

    // Settings
    var loginTipDismissed = UserDefaults.standard.bool(forKey: "elena.loginTipDismissed")
    var closeness = Closeness(rawValue: UserDefaults.standard.string(forKey: "elena.closeness") ?? "") ?? .balanced {
        didSet { UserDefaults.standard.set(closeness.rawValue, forKey: "elena.closeness") }
    }
    var justLoggedIn = false

    let api: API
    private var resuming = false
    private var voicemailTimer: Timer?

    init(api: API = API()) {
        self.api = api
    }

    // MARK: Derived

    var persona: Persona { contents.customization?.persona ?? .default }
    /// Her own voice (a Discover match's); nil is her default.
    var herVoice: String? { contents.customization?.voice }
    /// The chat on screen: "main" or a Discover match's card id.
    var openChatId: String { vault?.matchId ?? AppModel.mainChat }
    static let mainChat = "main"
    /// A private (pattern) chat kept open while you visit a match, so coming back needs no pattern.
    private var parkedPattern: Vault?
    /// Opened from the Calls tab: the chat shows her call screen ("call") or voicemails.
    var pendingOpen: String?

    static var activeChat: String {
        get { UserDefaults.standard.string(forKey: "elena.activeChat") ?? mainChat }
        set { UserDefaults.standard.set(newValue == mainChat ? nil : newValue, forKey: "elena.activeChat") }
    }
    var herName: String { persona.name.isEmpty ? Companion.defaultName : persona.name }
    var userName: String? { contents.name }
    var loggedIn: Bool { vault?.isPattern ?? false }
    var messages: [StoredMessage] { contents.messages }
    var visibleMessages: [StoredMessage] { contents.messages.filter(\.isVisible) }
    var memoriesAboutUser: [StoredMemory] { contents.memories.filter { Companion.isAboutUser($0, herName: herName) } }
    /// Every photo she sent, oldest first.
    var photos: [StoredMessage] { contents.messages.filter { $0.photoId != nil && $0.locked == nil } }
    var references: [String] { contents.customization?.portraits ?? [] }

    var avatar: UIImage? {
        if let id = contents.contactPhoto, let img = image(id) { return img }
        if let b64 = contents.customization?.portraits.first, let d = Data(base64Encoded: b64), let img = UIImage(data: d) {
            return img
        }
        if let id = photos.last?.photoId { return image(id) }
        return openChatId == AppModel.mainChat ? Bundled.image("ref-3") : nil
    }

    func image(_ id: String) -> UIImage? {
        if let hit = mediaCache.object(forKey: id as NSString) { return hit }
        guard let data = vault?.media(id), let img = UIImage(data: data) else { return nil }
        mediaCache.setObject(img, forKey: id as NSString)
        return img
    }

    func media(_ id: String) -> Data? { vault?.media(id) }

    func show(_ text: String, ms: Int = 1400) {
        let t = Toast(text: text)
        toast = t
        Task {
            try? await Task.sleep(for: .milliseconds(ms))
            if toast == t { toast = nil }
        }
    }

    // MARK: Opening chats

    /// Opens the main chat (or keeps the open private chat) and loads everything.
    func start() async {
        if vault == nil, AppModel.activeChat != AppModel.mainChat,
            let v = try? Vault.openMatch(AppModel.activeChat)
        {
            try? use(v)
        }
        if vault == nil {
            AppModel.activeChat = AppModel.mainChat
            do {
                try use(Vault.openDevice())
            } catch VaultError.unreadable {
                unreadable = true
                return
            } catch {
                storageError = "This phone blocked on-device storage, so nothing can be saved."
                return
            }
        }
        await afterOpen()
    }

    func use(_ v: Vault) throws {
        vault = v
        unreadable = false
        mediaCache.removeAllObjects()
        if !v.isMatch { AppModel.activeChat = AppModel.mainChat }
        // A match's chat shows her, never Elena: fill in her profile from her liked card if it's
        // missing, and replace a default opener with her own.
        if v.isMatch, let id = v.matchId {
            let store = DeckStore()
            if v.contents.customization == nil, let card = store.loadCards().first(where: { $0.id == id }) {
                v.update {
                    $0.customization = Customization(
                        persona: card.persona,
                        portraits: store.data(id, "portrait").map { [$0.base64EncodedString()] } ?? [],
                        voice: card.voice)
                }
            }
            if let persona = v.contents.customization?.persona,
                let i = v.contents.messages.firstIndex(where: { $0.id == "opener" }),
                [Companion.opener, Discover.opener(.default), Discover.legacyOpener(persona)].contains(v.contents.messages[i].content)
            {
                v.update { $0.messages[i].content = Discover.opener(persona) }
            }
        }
        if v.contents.messages.isEmpty {
            let opener = v.isMatch ? Discover.opener(v.contents.customization?.persona ?? .default) : Companion.opener
            v.update {
                $0.messages.append(StoredMessage(id: "opener", role: .assistant, content: opener, createdAt: 0))
            }
        }
        contents = v.contents
        CheckIns.deliverDue(into: self)
    }

    private func afterOpen() async {
        ready = true
        readyAt = Date()
        deliverVoicemails()
        voicemailTimer?.invalidate()
        voicemailTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.deliverVoicemails() }
        }
        Task { await refreshWallet() }
        if !coinBlocked { Task { await resumePhoto() } }
    }

    /// A private chat was unlocked; the chat screen finishes opening it.
    func openPrivate(_ v: Vault) {
        try? use(v)
        justLoggedIn = true
    }

    /// Back to the main chat.
    func logOut() async {
        vault = nil
        try? use(Vault.openDevice())
        await afterOpen()
        show("Logged out · back to your main chat", ms: 2400)
    }

    /// "Continue without logging in": back to the main chat, no toast.
    func logOutQuietly() async {
        guard vault?.isPattern ?? true else { return }
        vault = nil
        try? use(Vault.openDevice())
    }

    func dismissLoginTip() {
        loginTipDismissed = true
        UserDefaults.standard.set(true, forKey: "elena.loginTipDismissed")
    }

    func startOverUnreadable() async {
        Vault.resetDevice()
        unreadable = false
        vault = nil
        await start()
    }

    func restoreUnreadable(_ data: Data) async {
        Vault.resetDevice()
        vault = nil
        do {
            let v = try Vault.openDevice()
            try v.importBackup(data)
            try use(v)
            await afterOpen()
        } catch {
            show(error.localizedDescription, ms: 2600)
        }
    }

    // MARK: Discover matches

    /// Shows a chat: the main one (the private chat if you were in it) or a match's, made the
    /// first time with her look, portrait and voice.
    func switchChat(_ id: String, card: Card? = nil, portrait: Data? = nil) async {
        if id == AppModel.mainChat {
            if let v = vault, !v.isMatch { return }
            vault = nil
            // Forget the match that was open, or start() would reopen it instead of her chat.
            AppModel.activeChat = AppModel.mainChat
            if let p = parkedPattern {
                parkedPattern = nil
                try? use(p)
            }
            await start()
            return
        }
        if id == openChatId, vault != nil { return }
        do {
            let v = try Vault.openMatch(id)
            if v.contents.customization == nil, let card {
                v.update {
                    $0.customization = Customization(
                        persona: card.persona,
                        portraits: portrait.map { [$0.base64EncodedString()] } ?? [],
                        voice: card.voice)
                }
            }
            if let current = vault, current.isPattern { parkedPattern = current }
            try use(v)
            AppModel.activeChat = id
            await afterOpen()
        } catch {
            show("Her chat couldn't open on this phone.", ms: 2600)
        }
    }

    // MARK: Store helpers

    func refreshContents() { contents = vault?.contents ?? contents }

    private func mutate(_ change: (inout VaultContents) -> Void) {
        guard let vault else { return }
        vault.update(change)
        contents = vault.contents
    }

    @discardableResult
    private func add(_ role: Role, _ content: String, photoId: String? = nil, audioId: String? = nil) -> StoredMessage {
        let last = contents.messages.last?.createdAt ?? 0
        let m = StoredMessage(
            id: UUID().uuidString.lowercased(), role: role, content: content, photoId: photoId,
            audioId: audioId, createdAt: max(Clock.ms(), last + 1))
        mutate { $0.messages.append(m) }
        if role == .assistant {
            Notifier.herMessage(name: herName, text: content, image: photoId.flatMap { media($0) })
        }
        return m
    }

    func saveName(_ name: String?) { mutate { $0.name = name } }

    func saveCustomization(_ c: Customization?) {
        // Her own voice (a Discover match's) stays when her look is edited.
        var next = c
        if next != nil, next?.voice == nil { next?.voice = contents.customization?.voice }
        mutate { $0.customization = next }
    }

    func forget(_ memory: StoredMemory) { mutate { $0.memories.removeAll { $0.id == memory.id } } }

    func setContactPhoto(_ id: String?) {
        mutate { $0.contactPhoto = id }
        show(id == nil ? "Back to her default picture" : "Her contact photo ♡ new photos of her will match it", ms: 2400)
    }

    private var anchor: String? {
        guard let id = contents.contactPhoto, let data = media(id) else { return nil }
        return "data:image/jpeg;base64,\(data.base64EncodedString())"
    }

    private func needCoins(_ reason: WalletReason, cost: Int?, balance: Int?) {
        if let balance { wallet.balance = balance }
        walletPrompt = WalletPrompt(reason: reason, cost: cost)
    }

    // MARK: Sending

    func send(_ raw: String, resend: Bool = false) async {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !sending, ready, vault != nil else { return }
        photoConfirm = false
        error = nil
        retry = nil
        sending = true
        CheckIns.userSent()

        var before = contents.messages
        let isResend = resend && before.last?.role == .user && before.last?.content == trimmed
        if isResend { before.removeLast() }
        let ctx = Companion.buildContext(before)
        if !isResend { add(.user, trimmed) }

        var reply = ""
        var replySaved = false
        func saveReply() {
            guard !replySaved, !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
            replySaved = true
            add(.assistant, reply.trimmingCharacters(in: .whitespacesAndNewlines))
            draft = ""
        }

        var body: [String: Any] = [
            "message": trimmed,
            "history": jsonObject(ctx.history),
            "memories": contents.memories.map { ["content": $0.content, "kind": $0.kind, "importance": $0.importance] },
            "summary": contents.summary,
            "userName": orNull(userName),
            "timeZone": TimeZone.current.identifier,
            "toSummarize": jsonObject(ctx.toSummarize.map { Turn(role: $0.role, content: $0.content) }),
            "persona": jsonObject(persona),
        ]
        if let w = wallet.walletId ?? WalletInfo.storedId { body["walletId"] = w }

        defer {
            draft = ""
            if !resuming { photoPending = false; progress = nil }
            sending = false
        }
        do {
            let stream = try await api.events("chat", body)
            for try await e in stream {
                switch e["type"]?.string {
                case "text":
                    reply += e["delta"]?.string ?? ""
                    draft = reply
                case "photo_pending":
                    saveReply()
                    if let req = e["request"] {
                        var history = ctx.history + [Turn(role: .user, content: trimmed)]
                        if !reply.isEmpty { history.append(Turn(role: .assistant, content: reply.trimmingCharacters(in: .whitespacesAndNewlines))) }
                        mutate { $0.pendingPhoto = PendingPhoto(request: req, history: history, startedAt: Clock.ms()) }
                    }
                    progress = PhotoProgressState()
                    photoPending = true
                case "done":
                    saveReply()
                    sending = false
                case "memories":
                    let items = (e["items"]?.array ?? []).compactMap { j -> MemoryItem? in
                        guard let c = j["content"]?.string else { return nil }
                        return MemoryItem(content: c, kind: j["kind"]?.string ?? "fact", importance: j["importance"]?.int ?? 3, about: j["about"]?.string)
                    }
                    let now = Clock.ms()
                    mutate { c in
                        for (i, m) in items.enumerated() {
                            c.memories.append(StoredMemory(content: m.content, kind: m.kind, importance: m.importance, about: m.about,
                                                           id: UUID().uuidString.lowercased(), createdAt: now + Double(i)))
                        }
                    }
                case "summary":
                    let ids = Set(ctx.toSummarize.map(\.id))
                    let text = e["text"]?.string ?? ""
                    mutate { c in
                        c.summary = text
                        for i in c.messages.indices where ids.contains(c.messages[i].id) { c.messages[i].summarized = true }
                    }
                case "error":
                    throw HTTPFailure(status: 500, body: .object(["error": .string(e["message"]?.string ?? "Something went wrong.")]))
                default:
                    break
                }
            }
            saveReply()
            if wallet.enabled { Task { await refreshWallet() } }
            if contents.pendingPhoto != nil { Task { await resumePhoto() } }
        } catch let f as HTTPFailure where f.needCoins != nil {
            needCoins(.message, cost: f.needCoins?.cost, balance: f.needCoins?.balance)
            error = "You're out of coins for today's messages."
            retry = .text(trimmed)
        } catch {
            saveReply()
            if contents.pendingPhoto != nil {
                Task { await resumePhoto() }
            } else if isNetworkError(error) {
                self.error = "Connection dropped while she was replying."
                retry = .text(trimmed)
            } else {
                self.error = error.localizedDescription.isEmpty ? "Something went wrong." : error.localizedDescription
            }
        }
    }

    /// The camera button: offer "another like it?" after a photo, otherwise ask for one.
    func askPhoto() async {
        if visibleMessages.last?.photoId != nil {
            photoConfirm = true
        } else {
            await send(Companion.askPhoto)
        }
    }

    func retryNow() async {
        switch retry {
        case .text(let t): await send(t, resend: true)
        case .photo: await resumePhoto()
        case nil: break
        }
    }

    // MARK: Photos

    func resumePhoto() async {
        guard !resuming, let pending = contents.pendingPhoto else { return }
        resuming = true
        defer {
            resuming = false
            photoPending = false
            progress = nil
        }
        error = nil
        retry = nil
        photoPending = true
        progress = PhotoProgressState()
        let bg = UIApplication.shared.beginBackgroundTask(withName: "photo") {}
        defer { UIApplication.shared.endBackgroundTask(bg) }

        for attempt in 1...3 {
            var body: [String: Any] = [
                "request": jsonObject(pending.request),
                "history": jsonObject(pending.history),
                "persona": jsonObject(persona),
                "references": references,
            ]
            if let a = anchor { body["anchor"] = a }
            if let w = wallet.walletId ?? WalletInfo.storedId { body["walletId"] = w }
            var finished = false
            var gotPhoto = false
            do {
                let stream = try await api.events("photo", body)
                for try await e in stream {
                    switch e["type"]?.string {
                    case "photo_progress":
                        progress = (progress ?? PhotoProgressState()).next(
                            attempt: e["attempt"]?.int ?? attempt, expectMs: e["expectMs"]?.number ?? 16000)
                    case "photo":
                        guard let b64 = e["base64"]?.string, let bytes = Data(base64Encoded: b64) else { continue }
                        progress?.done = true
                        try? await Task.sleep(for: .milliseconds(400))
                        let caption = e["caption"]?.string ?? "[photo]"
                        if let rec = try? vault?.addMedia(bytes, mime: e["mime"]?.string ?? "image/jpeg", caption: caption) {
                            contents = vault?.contents ?? contents
                            mutate { $0.pendingPhoto = nil }
                            add(.assistant, caption, photoId: rec.id)
                        }
                        photoPending = false
                        progress = nil
                        gotPhoto = true
                        Task { await refreshWallet() }
                    case "photo_locked":
                        // Made but not paid for: show it blurred, with a button to unlock it.
                        guard let token = e["token"]?.string, let tokenBytes = Data(base64Encoded: token) else { continue }
                        progress?.done = true
                        try? await Task.sleep(for: .milliseconds(400))
                        let caption = e["caption"]?.string ?? "[photo]"
                        let preview = LockedPreview.png(
                            rgbBase64: e["preview"]?.string ?? "", width: e["w"]?.int ?? 0, height: e["h"]?.int ?? 0)
                        if let rec = try? vault?.addMedia(preview, mime: "image/png", caption: caption),
                            let tok = try? vault?.addMedia(tokenBytes, mime: "application/octet-stream", caption: "[locked photo]")
                        {
                            contents = vault?.contents ?? contents
                            mutate { $0.pendingPhoto = nil }
                            let m = StoredMessage(
                                id: UUID().uuidString.lowercased(), role: .assistant, content: caption, photoId: rec.id,
                                createdAt: max(Clock.ms(), (contents.messages.last?.createdAt ?? 0) + 1),
                                locked: LockedPhoto(tokenId: tok.id, cost: e["cost"]?.int ?? wallet.prices.photo))
                            mutate { $0.messages.append(m) }
                            Notifier.herMessage(name: herName, text: "sent you a photo 🔒", image: nil)
                        }
                        photoPending = false
                        progress = nil
                        gotPhoto = true
                    case "photo_note":
                        if let t = e["text"]?.string, !t.isEmpty { add(.assistant, t) }
                        mutate { $0.pendingPhoto = nil }
                        finished = true
                    case "need_coins":
                        coinBlocked = true
                        needCoins(.photo, cost: e["cost"]?.int, balance: e["balance"]?.int)
                        return
                    case "photo_failed":
                        if let n = e["notice"]?.string { error = n }
                        if let t = e["text"]?.string, !t.isEmpty { add(.assistant, t) }
                        mutate { $0.pendingPhoto = nil }
                        finished = true
                    case "done":
                        if gotPhoto { finished = true }
                    case "error":
                        break
                    default:
                        break
                    }
                    if finished { break }
                }
                if gotPhoto || finished { return }
            } catch {
                // Retry below.
            }
            if attempt < 3 { try? await Task.sleep(for: .milliseconds(1500 * attempt)) }
        }
        error = "Her photo didn't come through."
        retry = .photo
    }

    // MARK: Personal orders

    func order(tier: String, name: String, scene: PersonalScene, customScene: String, message: String) async {
        guard !ordering else { return }
        ordering = true
        error = nil
        let what = tier == "full" ? "photo + voice note" : "photo"
        add(.user, "✍️ Personal \(what) for \(name) · \(scene.label)\(message.isEmpty ? "" : " · \"\(message)\"")")
        photoPending = true
        progress = PhotoProgressState()
        var gotPhoto = false
        defer {
            ordering = false
            photoPending = false
            progress = nil
            Task { await refreshWallet() }
        }
        var body: [String: Any] = [
            "tier": tier, "name": name, "sceneId": scene.id, "customScene": customScene,
            "message": message, "persona": jsonObject(persona), "references": references,
            "voice": orNull(herVoice),
        ]
        if let a = anchor { body["anchor"] = a }
        if let w = wallet.walletId ?? WalletInfo.storedId { body["walletId"] = w }
        let bg = UIApplication.shared.beginBackgroundTask(withName: "personal") {}
        defer { UIApplication.shared.endBackgroundTask(bg) }
        do {
            let stream = try await api.events("personal", body)
            for try await e in stream {
                switch e["type"]?.string {
                case "photo_progress":
                    progress = (progress ?? PhotoProgressState()).next(attempt: e["attempt"]?.int ?? 1, expectMs: e["expectMs"]?.number ?? 16000)
                case "photo":
                    guard let b64 = e["base64"]?.string, let bytes = Data(base64Encoded: b64) else { continue }
                    let caption = e["caption"]?.string ?? "[photo]"
                    if let rec = try? vault?.addMedia(bytes, mime: "image/jpeg", caption: caption) {
                        contents = vault?.contents ?? contents
                        add(.assistant, caption, photoId: rec.id)
                    }
                    gotPhoto = true
                    photoPending = false
                case "voice":
                    guard let b64 = e["base64"]?.string, let bytes = Data(base64Encoded: b64) else { continue }
                    let transcript = e["transcript"]?.string ?? ""
                    if let rec = try? vault?.addMedia(bytes, mime: e["mime"]?.string ?? "audio/mpeg", caption: "[voice note] \(transcript)") {
                        contents = vault?.contents ?? contents
                        add(.assistant, "[voice note] \(transcript)", audioId: rec.id)
                    }
                case "photo_note":
                    if let t = e["text"]?.string, !t.isEmpty { add(.assistant, t) }
                case "need_coins":
                    needCoins(.personal, cost: e["cost"]?.int, balance: e["balance"]?.int)
                case "photo_failed":
                    error = e["notice"]?.string ?? "Her personal photo didn't come out. Your coins are back."
                case "error":
                    error = e["message"]?.string ?? "Your order didn't go through. Try again."
                default:
                    break
                }
            }
        } catch let f as HTTPFailure {
            if let n = f.needCoins { needCoins(.personal, cost: n.cost, balance: n.balance) }
            else { error = f.body["error"]?.string ?? "Your order didn't go through. Try again." }
        } catch {
            self.error = gotPhoto
                ? "The connection dropped before everything arrived."
                : "Your order didn't go through. Check your connection; unused coins come back."
        }
    }

    // MARK: Wallet

    func refreshWallet(paid: String? = nil) async {
        var body: [String: Any] = ["walletId": orNull(wallet.walletId ?? WalletInfo.storedId)]
        if let paid { body["paid"] = paid }
        guard let res = try? await api.post("wallet", body) else { return }
        let added = wallet.apply(res.body)
        if added > 0 {
            walletPrompt = nil
            show("\(added) coins added", ms: 2400)
            mutate { $0.voicemails = Voicemails.afterPurchase($0.voicemails, now: Clock.ms()) }
            coinBlocked = false
            if let id = unlockAfterPurchase {
                unlockAfterPurchase = nil
                Task { await unlockPhoto(id) }
            }
            Task { await resumePhoto() }
        }
    }

    /// Pays a locked photo's coins and swaps its blurred preview for the real photo.
    func unlockPhoto(_ messageId: String) async {
        guard unlocking == nil, let msg = contents.messages.first(where: { $0.id == messageId }),
            let locked = msg.locked, let photoId = msg.photoId
        else { return }
        let token = locked.token ?? locked.tokenId.flatMap { media($0) }?.base64EncodedString()
        guard let token else {
            show("This photo can't be unlocked anymore.", ms: 2600)
            return
        }
        unlocking = messageId
        defer { unlocking = nil }
        let body: [String: Any] = [
            "walletId": orNull(wallet.walletId ?? WalletInfo.storedId),
            "token": token,
            "cost": locked.cost,
        ]
        do {
            let res = try await api.post("photo-unlock", body)
            if res.status == 402 {
                unlockAfterPurchase = messageId
                needCoins(.photo, cost: res.body["cost"]?.int, balance: res.body["balance"]?.int)
                return
            }
            guard (200..<300).contains(res.status), let b64 = res.body["base64"]?.string,
                let bytes = Data(base64Encoded: b64)
            else {
                show(res.body["error"]?.string ?? "Couldn't unlock that photo. Try again.", ms: 2600)
                return
            }
            if let balance = res.body["balance"]?.int { wallet.balance = balance }
            try vault?.replaceMedia(photoId, bytes: bytes, mime: res.body["mime"]?.string ?? "image/jpeg")
            if let tokenId = locked.tokenId { vault?.removeMedia(tokenId) }
            mediaCache.removeObject(forKey: photoId as NSString)
            contents = vault?.contents ?? contents
            mutate { c in
                if let i = c.messages.firstIndex(where: { $0.id == messageId }) { c.messages[i].locked = nil }
            }
        } catch {
            show("Couldn't unlock that photo. Check your connection.", ms: 2600)
        }
    }

    /// Starts Stripe checkout; returns an error to show, or nil once the checkout page opens.
    func buy(_ pack: CoinPack) async -> String? {
        let body: [String: Any] = ["walletId": orNull(wallet.walletId ?? WalletInfo.storedId), "pack": pack.id]
        guard let res = try? await api.post("checkout", body) else { return "Checkout couldn't start. Try again." }
        if let s = res.body["url"]?.string, let url = URL(string: s) {
            walletPrompt = nil
            try? await Task.sleep(for: .milliseconds(450))
            checkoutURL = url
            return nil
        }
        return res.body["error"]?.string ?? "Checkout couldn't start. Try again."
    }

    /// Stripe sent the buyer back (`…/?paid=cs_…`).
    func checkoutReturned(_ url: URL) async {
        checkoutURL = nil
        let paid = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "paid" }?.value
        await refreshWallet(paid: paid)
    }

    // MARK: Calls and voicemails

    func callContext() -> (context: [String: Any], variables: [String: String]) {
        Companion.callContext(persona: persona, summary: contents.summary, memories: contents.memories,
                              messages: contents.messages, userName: userName)
    }

    func saveCall(seconds: Int) {
        mutate { $0.voicemails = Voicemails.afterCall($0.voicemails, now: Clock.ms()) }
        let line = Companion.callLog(seconds: seconds, perMinute: wallet.prices.callPerMinute)
        let m = StoredMessage(id: UUID().uuidString.lowercased(), role: .assistant, content: line,
                              createdAt: max(Clock.ms(), (contents.messages.last?.createdAt ?? 0) + 1))
        mutate { $0.messages.append(m) }
    }

    func deliverVoicemails() {
        let r = Voicemails.deliverDue(contents.voicemails, now: Clock.ms())
        guard r.added > 0 else { return }
        mutate { $0.voicemails = r.state }
        let text = r.added == 1 ? "\(herName) left you a voicemail" : "\(herName) left you \(r.added) voicemails"
        show(text, ms: 2600)
        Notifier.post(title: herName, body: r.added == 1 ? "left you a voicemail" : "left you \(r.added) voicemails", image: nil)
    }

    /// Pays for and fetches a locked voicemail. Returns its audio, or nil.
    func unlockVoicemail(_ id: String) async -> Data? {
        guard let item = contents.voicemails.items.first(where: { $0.id == id }) else { return nil }
        defer { Task { await refreshWallet() } }
        let body: [String: Any] = [
            "walletId": orNull(wallet.walletId ?? WalletInfo.storedId),
            "context": callContext().context,
            "when": Voicemails.whenLabel(item.at),
            "voice": orNull(herVoice),
            "persona": jsonObject(persona),
        ]
        do {
            let res = try await api.post("voicemail", body)
            if res.status == 402 {
                needCoins(.voicemail, cost: res.body["cost"]?.int, balance: res.body["balance"]?.int)
                return nil
            }
            guard (200..<300).contains(res.status), let b64 = res.body["base64"]?.string, let bytes = Data(base64Encoded: b64) else {
                show(res.body["error"]?.string ?? "Her voicemail won't play right now.", ms: 2600)
                return nil
            }
            let transcript = res.body["transcript"]?.string ?? ""
            let rec = try vault?.addMedia(bytes, mime: res.body["mime"]?.string ?? "audio/mpeg", caption: "[voicemail: \(transcript)]")
            contents = vault?.contents ?? contents
            mutate { c in
                if let i = c.voicemails.items.firstIndex(where: { $0.id == id }) {
                    c.voicemails.items[i].audioId = rec?.id
                    c.voicemails.items[i].transcript = transcript
                    c.voicemails.items[i].seconds = res.body["seconds"]?.int ?? item.seconds
                }
            }
            return bytes
        } catch {
            show("Her voicemail won't play right now. Check your connection.", ms: 2600)
            return nil
        }
    }

    func markHeard(_ id: String) {
        mutate { c in
            if let i = c.voicemails.items.firstIndex(where: { $0.id == id }) { c.voicemails.items[i].heard = true }
        }
    }

    // MARK: Backup and delete

    func exportBackup() -> URL? {
        guard let data = try? vault?.exportBackup() else { return nil }
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("elena-backup-\(f.string(from: Date())).json")
        try? data.write(to: url)
        return url
    }

    func importBackup(_ data: Data) {
        do {
            try vault?.importBackup(data)
            mediaCache.removeAllObjects()
            contents = vault?.contents ?? contents
            show("Backup restored", ms: 2400)
        } catch {
            show(error.localizedDescription.isEmpty ? "Couldn't read that backup." : error.localizedDescription, ms: 2600)
        }
    }

    func deleteChat() async {
        vault?.erase()
        vault = nil
        AppModel.activeChat = AppModel.mainChat
        try? use(Vault.openDevice())
        await afterOpen()
    }
}
