import Foundation

struct CoinPrices: Equatable {
    var photo = 5, look = 10, message = 1, personalQuick = 20, personalFull = 40, callPerMinute = 10,
        voicemail = 5

    init() {}

    init(_ j: JSONValue?) {
        photo = j?["photo"]?.int ?? photo
        look = j?["look"]?.int ?? look
        message = j?["message"]?.int ?? message
        personalQuick = j?["personalQuick"]?.int ?? personalQuick
        personalFull = j?["personalFull"]?.int ?? personalFull
        callPerMinute = j?["callPerMinute"]?.int ?? callPerMinute
        voicemail = j?["voicemail"]?.int ?? voicemail
    }
}

struct CoinPack: Equatable, Identifiable {
    var id: String
    var name: String
    var coins: Int
    var cents: Int
    var badge: String?

    var price: String { String(format: "$%.2f", Double(cents) / 100) }

    static let defaults: [CoinPack] = [
        .init(id: "starter", name: "Starter", coins: 25, cents: 99),
        .init(id: "popular", name: "Popular", coins: 150, cents: 499, badge: "Most popular"),
        .init(id: "best", name: "Best Value", coins: 400, cents: 999, badge: "Best value"),
    ]
}

/// The coin wallet as /api/wallet describes it.
struct WalletInfo: Equatable {
    var enabled = false
    var payments = false
    var walletId: String?
    var balance = 0
    var prices = CoinPrices()
    var packs = CoinPack.defaults
    var freeMessagesPerDay = 20

    static var storedId: String? {
        get { Keychain.get("omegle.wallet").flatMap { String(data: $0, encoding: .utf8) } }
        set {
            if let v = newValue { Keychain.set(Data(v.utf8), for: "omegle.wallet") }
            else { Keychain.delete("omegle.wallet") }
        }
    }

    /// Applies a /api/wallet answer; returns the coins just added by a purchase.
    mutating func apply(_ j: JSONValue) -> Int {
        guard j["enabled"] == .bool(true), let id = j["walletId"]?.string else {
            enabled = false
            return 0
        }
        if id != walletId || WalletInfo.storedId != id { WalletInfo.storedId = id }
        walletId = id
        enabled = true
        payments = j["payments"] == .bool(true)
        balance = j["balance"]?.int ?? balance
        prices = CoinPrices(j["prices"])
        freeMessagesPerDay = j["freeMessagesPerDay"]?.int ?? freeMessagesPerDay
        if let list = j["packs"]?.array {
            let parsed = list.compactMap { p -> CoinPack? in
                guard let id = p["id"]?.string, let coins = p["coins"]?.int, let cents = p["cents"]?.int else { return nil }
                return CoinPack(id: id, name: p["name"]?.string ?? id, coins: coins, cents: cents, badge: p["badge"]?.string)
            }
            if !parsed.isEmpty { packs = parsed }
        }
        return j["added"]?.int ?? 0
    }
}

/// Why the wallet sheet is open (it changes the title and subtitle).
enum WalletReason: Equatable {
    case browse, photo, voicemailMore, voicemail, personal, look, message
}

struct WalletPrompt: Equatable, Identifiable {
    var reason: WalletReason
    var cost: Int?
    var id: String { "\(reason)-\(cost ?? -1)" }
}
