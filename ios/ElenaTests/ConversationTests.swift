import XCTest
@testable import Elena

final class ConversationTests: XCTestCase {
    private func snap(_ role: String, _ text: String, _ kind: Message.Kind = .text, caption: String? = nil)
        -> MessageSnapshot
    {
        MessageSnapshot(role: role, text: text, kind: kind, caption: caption)
    }

    func testTurnsKeepTextAndUsePhotoCaptions() {
        let turns = Conversation.turns(from: [
            snap("assistant", "hey you"),
            snap("user", "  send a pic  "),
            snap("assistant", "", .photo, caption: "[photo: selfie, red dress, café]"),
            snap("user", "wow"),
        ])
        XCTAssertEqual(turns, [
            Turn(role: "assistant", content: "hey you"),
            Turn(role: "user", content: "send a pic"),
            Turn(role: "assistant", content: "[photo: selfie, red dress, café]"),
            Turn(role: "user", content: "wow"),
        ])
    }

    func testTurnsSkipUnfinishedPhotosAndEmptyText() {
        let turns = Conversation.turns(from: [
            snap("assistant", "", .pendingPhoto),
            snap("assistant", "it didn't send", .failedPhoto),
            snap("assistant", "", .photo, caption: nil),
            snap("user", "   "),
            snap("user", "hello"),
        ])
        XCTAssertEqual(turns, [Turn(role: "user", content: "hello")])
    }

    func testTurnsKeepOnlyTheMostRecent() {
        let many = (0..<50).map { snap($0 % 2 == 0 ? "user" : "assistant", "m\($0)") }
        let turns = Conversation.turns(from: many)
        XCTAssertEqual(turns.count, Conversation.historyLimit)
        XCTAssertEqual(turns.first?.content, "m10")
        XCTAssertEqual(turns.last?.content, "m49")
    }

    func testShortCaption() {
        XCTAssertEqual(Conversation.shortCaption("[photo: selfie, red dress, café]"), "selfie, red dress, café")
        XCTAssertEqual(Conversation.shortCaption(nil), "photo")
        XCTAssertEqual(Conversation.shortCaption("  "), "photo")
        XCTAssertEqual(Conversation.shortCaption("plain"), "plain")
    }

    func testGreetingFollowsTheTimeOfDay() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        func at(_ hour: Int) -> Date {
            calendar.date(from: DateComponents(year: 2026, month: 12, day: 5, hour: hour))!
        }
        XCTAssertEqual(Conversation.greeting(at: at(8), calendar: calendar), "good morning you")
        XCTAssertEqual(Conversation.greeting(at: at(14), calendar: calendar), "how's your afternoon going?")
        XCTAssertEqual(Conversation.greeting(at: at(23), calendar: calendar), "can't sleep, talk to me?")
        XCTAssertEqual(Conversation.greeting(at: at(2), calendar: calendar), "can't sleep, talk to me?")
    }

    func testCleanName() {
        XCTAssertNil(Conversation.cleanName("   "))
        XCTAssertEqual(Conversation.cleanName("  Sam "), "Sam")
        XCTAssertEqual(Conversation.cleanName(String(repeating: "a", count: 60))?.count, 40)
    }
}
