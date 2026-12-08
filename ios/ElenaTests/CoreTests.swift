import CryptoKit
import XCTest
@testable import Elena

final class CompanionTests: XCTestCase {
    private func msg(_ i: Int, _ role: Role = .user, summarized: Bool? = nil) -> StoredMessage {
        StoredMessage(id: "m\(i)", role: role, content: "message \(i)", createdAt: Double(i), summarized: summarized)
    }

    func testContextKeepsTheLast30AndSummarizesOnce20OlderPileUp() {
        let few = (0..<45).map { msg($0) }
        let a = Companion.buildContext(few)
        XCTAssertEqual(a.history.count, 30)
        XCTAssertEqual(a.history.first?.content, "message 15")
        XCTAssertTrue(a.toSummarize.isEmpty)  // 15 older: not yet

        let many = (0..<55).map { msg($0) }
        let b = Companion.buildContext(many)
        XCTAssertEqual(b.toSummarize.count, 25)
        XCTAssertEqual(b.toSummarize.first?.id, "m0")

        let some = (0..<55).map { msg($0, summarized: $0 < 10 ? true : nil) }
        XCTAssertEqual(Companion.buildContext(some).toSummarize.count, 0)  // 15 unsummarized
    }

    func testMemoriesAboutHerAreHidden() {
        XCTAssertTrue(Companion.isAboutUser(content: "Has a dog called Max", about: nil, herNames: ["Elena"]))
        XCTAssertFalse(Companion.isAboutUser(content: "Elena loves sushi", about: nil, herNames: ["Elena"]))
        XCTAssertFalse(Companion.isAboutUser(content: "She grew up in Lisbon", about: nil, herNames: ["Elena"]))
        XCTAssertTrue(Companion.isAboutUser(content: "Herbert is his brother", about: nil, herNames: ["Elena"]))
        XCTAssertFalse(Companion.isAboutUser(content: "Mia Rose likes jazz", about: nil, herNames: ["Mia Rose"]))
        XCTAssertTrue(Companion.isAboutUser(content: "Elena said hi", about: "user", herNames: ["Elena"]))
    }

    func testCallLogRoundTrip() {
        let line = Companion.callLog(seconds: 125, perMinute: 10)
        XCTAssertEqual(line, "📞 Voice call · 2:05 · 30 coins (free in preview)")
        XCTAssertFalse(line.contains("voice)"))
        let parsed = Companion.parseCallLog(line)
        XCTAssertEqual(parsed?.length, "2:05")
        // Older lines named a voice; it is parsed but never shown.
        XCTAssertEqual(Companion.parseCallLog("📞 Voice call · 0:51 · 10 coins (Hope voice)")?.length, "0:51")
        XCTAssertNil(Companion.parseCallLog("hello"))
        XCTAssertEqual(Companion.callCost(seconds: 0), 0)
        XCTAssertEqual(Companion.callCost(seconds: 61), 20)
    }

    func testNoteNames() {
        XCTAssertEqual(Companion.cleanNoteName("  José   María "), "José María")
        XCTAssertEqual(Companion.cleanNoteName("O'Neil-Smith"), "O'Neil-Smith")
        XCTAssertNil(Companion.cleanNoteName("1234"))
        XCTAssertNil(Companion.cleanNoteName(String(repeating: "a", count: 21)))
        XCTAssertEqual(Companion.cleanNoteName("Sam<script>"), "Samscript")
    }

    func testProgressNeverGoesBackwards() {
        let start = Date(timeIntervalSince1970: 0)
        let p = PhotoProgressState(startedAt: start)
        XCTAssertEqual(p.percent(at: start), 0, accuracy: 0.001)
        let mid = p.percent(at: start.addingTimeInterval(8))
        XCTAssertGreaterThan(mid, 50)
        XCTAssertLessThan(p.percent(at: start.addingTimeInterval(1000)), 95.001)
        let retry = p.next(attempt: 2, expectMs: 25000, now: start.addingTimeInterval(8))
        XCTAssertEqual(retry.percent(at: start.addingTimeInterval(8)), mid, accuracy: 0.001)
        var done = retry
        done.done = true
        XCTAssertEqual(done.percent(), 100)
    }

    func testPatternFillsSkippedDots() {
        XCTAssertEqual(Pattern.extend([0], with: 4), [0, 1, 2, 3, 4])
        XCTAssertEqual(Pattern.extend([0], with: 24), [0, 6, 12, 18, 24])
        XCTAssertEqual(Pattern.extend([0, 2], with: 2), [0, 2])
        XCTAssertEqual(Pattern.extend([0, 1], with: 3), [0, 1, 2, 3])
        XCTAssertEqual(Pattern.extend([], with: 7), [7])
    }
}

final class VoicemailTests: XCTestCase {
    func testFirstCallStartsTheClock() {
        let s = Voicemails.afterCall(VoicemailState(), now: 1000)
        XCTAssertEqual(s.firstCallAt, 1000)
        XCTAssertEqual(s.nextAt, 1000 + Voicemails.firstMs)
        XCTAssertEqual(Voicemails.afterCall(s, now: 5000), s)
    }

    func testDeliveryCatchesUpAtMostThreeAndStopsAtTheLimit() {
        var n = 0
        let s = Voicemails.afterCall(VoicemailState(), now: 0)
        let r = Voicemails.deliverDue(s, now: 1e12, rand: { 0 }, newId: { n += 1; return "v\(n)" })
        XCTAssertEqual(r.added, 3)
        XCTAssertNil(r.state.nextAt)
        XCTAssertTrue(Voicemails.bonusAvailable(r.state))
        let bought = Voicemails.afterPurchase(r.state, now: 1e12, rand: { 0 })
        XCTAssertEqual(bought.nextAt, 1e12 + Voicemails.minGapMs)
        let more = Voicemails.deliverDue(bought, now: 2e12, rand: { 0 })
        XCTAssertEqual(more.state.items.count, 5)
        XCTAssertNil(more.state.nextAt)
    }

    func testLabels() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let tue2am = cal.date(from: DateComponents(year: 2026, month: 12, day: 1, hour: 2))!
        XCTAssertEqual(Voicemails.whenLabel(Clock.ms(tue2am), calendar: cal), "Tuesday, late at night")
        let tue7pm = cal.date(from: DateComponents(year: 2026, month: 12, day: 1, hour: 19))!
        XCTAssertEqual(Voicemails.whenLabel(Clock.ms(tue7pm), calendar: cal), "Tuesday evening")
        let now = Clock.ms(cal.date(from: DateComponents(year: 2026, month: 12, day: 1, hour: 21))!)
        XCTAssertEqual(Voicemails.listTime(Clock.ms(tue7pm), now: now, calendar: cal), "7:00 PM")
        XCTAssertEqual(Voicemails.listTime(now - 24 * 3600 * 1000, now: now, calendar: cal), "Yesterday")
        XCTAssertEqual(Voicemails.listTime(now - 30 * 24 * 3600 * 1000, now: now, calendar: cal), "Nov 1")
    }
}

final class PersonaTests: XCTestCase {
    func testEncodesFlatLikeTheWeb() throws {
        let data = try JSONEncoder().encode(Persona.default)
        let obj = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: String])
        XCTAssertEqual(obj["name"], "Elena")
        XCTAssertEqual(obj["hairColor"], "balayage")
        XCTAssertEqual(obj.count, 12)
    }

    func testUnknownChoicesFallBackToDefaults() throws {
        let json = #"{"name":"Mia","age":"18-20","eyes":"green"}"#
        let p = try JSONDecoder().decode(Persona.self, from: Data(json.utf8))
        XCTAssertEqual(p.name, "Mia")
        XCTAssertEqual(p[.age], "26-30")
        XCTAssertEqual(p[.eyes], "green")
        // Ages vary by name inside her band (25–29), like personaAge on the web.
        XCTAssertEqual(p.age, 29)
    }

    func testAppearanceMatchesTheWebWording() {
        XCTAssertTrue(Persona.default.appearance.hasPrefix(
            "27-year-old European woman, brunette hair with sun-kissed honey balayage highlights, long, loose and wavy, warm hazel eyes"))
        XCTAssertTrue(Persona.default.appearance.hasSuffix("small gold fish pendant"))
        XCTAssertEqual(Persona.cleanName(" Ana-María <3 "), "Ana-María")
    }
}

final class SSETests: XCTestCase {
    func testParsesDataLinesAndSkipsComments() {
        let body = ": keep-alive\n\ndata: {\"type\":\"text\",\"delta\":\"hi\"}\n\ndata: {\"type\":\"done\"}\n\n"
        let events = SSE.parseAll(body)
        XCTAssertEqual(events.count, 2)
        XCTAssertEqual(events[0]["delta"]?.string, "hi")
        XCTAssertNil(SSE.parse(": keep-alive"))
        XCTAssertEqual(SSE.parse("data: {\"type\":\"done\"}")?["type"]?.string, "done")
    }

    func testNeedCoins() {
        let f = HTTPFailure(status: 402, body: .object(["error": .string("need_coins"), "cost": .number(1), "balance": .number(0)]))
        XCTAssertEqual(f.needCoins?.cost, 1)
        XCTAssertNil(HTTPFailure(status: 429, body: .object(["error": .string("Slow down")])).needCoins)
    }

    func testWalletApply() {
        var w = WalletInfo()
        XCTAssertEqual(w.apply(.object(["enabled": .bool(false)])), 0)
        XCTAssertFalse(w.enabled)
        let added = w.apply(.object([
            "enabled": .bool(true), "payments": .bool(true), "walletId": .string("w-test"), "balance": .number(42),
            "added": .number(25), "prices": .object(["photo": .number(6)]),
        ]))
        XCTAssertEqual(added, 25)
        XCTAssertEqual(w.balance, 42)
        XCTAssertEqual(w.prices.photo, 6)
        XCTAssertEqual(w.prices.look, 10)
        XCTAssertEqual(CoinPack.defaults[1].price, "$4.99")
        WalletInfo.storedId = nil
    }
}

final class VaultTests: XCTestCase {
    private var base: URL!

    override func setUp() {
        base = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: base)
    }

    func testContentsAndMediaAreEncryptedAndReopen() throws {
        let key = SymmetricKey(size: .bits256)
        let v = try Vault(id: "t1", key: key, base: base)
        v.update { $0.messages.append(StoredMessage(id: "a", role: .user, content: "secret words", createdAt: 1)) }
        let rec = try v.addMedia(Data("jpegbytes".utf8), mime: "image/jpeg", caption: "[photo: x]")
        let raw = try Data(contentsOf: base.appendingPathComponent("t1/contents.bin"))
        XCTAssertNil(raw.range(of: Data("secret words".utf8)))

        let again = try Vault(id: "t1", key: key, base: base)
        XCTAssertEqual(again.contents.messages.first?.content, "secret words")
        XCTAssertEqual(again.media(rec.id), Data("jpegbytes".utf8))
        XCTAssertThrowsError(try Vault(id: "t1", key: SymmetricKey(size: .bits256), base: base))
    }

    func testBackupRoundTrip() throws {
        let v = try Vault(id: "t2", key: SymmetricKey(size: .bits256), base: base)
        v.update {
            $0.name = "Sam"
            $0.summary = "they met"
            $0.messages = [StoredMessage(id: "a", role: .assistant, content: "hey", createdAt: 0)]
        }
        try v.addMedia(Data([1, 2, 3]), mime: "audio/mpeg", caption: "[voice note] hi", id: "p1")
        let backup = try v.exportBackup()
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: backup) as? [String: Any])
        XCTAssertEqual(json["app"] as? String, "elena")
        XCTAssertEqual(json["version"] as? Int, 2)

        let w = try Vault(id: "t3", key: SymmetricKey(size: .bits256), base: base)
        try w.importBackup(backup)
        XCTAssertEqual(w.contents.name, "Sam")
        XCTAssertEqual(w.contents.messages.count, 1)
        XCTAssertEqual(w.media("p1"), Data([1, 2, 3]))
        XCTAssertEqual(w.contents.media.first?.mime, "audio/mpeg")
        XCTAssertThrowsError(try w.importBackup(Data("{\"app\":\"other\"}".utf8)))
    }

    func testPatternKeysAreStableAndDistinct() {
        let salt = Data(repeating: 7, count: 16)
        let a = PatternKey.derive([0, 1, 2, 3], salt: salt)
        let b = PatternKey.derive([0, 1, 2, 3], salt: salt)
        let c = PatternKey.derive([3, 2, 1, 0], salt: salt)
        XCTAssertEqual(a.id, b.id)
        XCTAssertEqual(a.id.count, 32)
        XCTAssertNotEqual(a.id, c.id)
    }
}

final class NotifierTests: XCTestCase {
    func testNotificationText() {
        XCTAssertEqual(Notifier.body(for: "hey you", hasImage: false), "hey you")
        XCTAssertEqual(Notifier.body(for: "[photo: selfie]", hasImage: true), "sent you a photo 📷")
        XCTAssertEqual(Notifier.body(for: "[voice note] hi", hasImage: false), "sent you a voice note 🎤")
        XCTAssertNil(Notifier.body(for: "📞 Voice call · 1:00", hasImage: false))
    }
}
