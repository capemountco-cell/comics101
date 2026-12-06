import XCTest
@testable import Elena

final class CheckInTests: XCTestCase {
    private var calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    private func at(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
        calendar.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
    }

    private var planner: CheckInPlanner { CheckInPlanner(calendar: calendar) }

    func testMessagesCloseTogetherAreOneSession() {
        let s = planner.sessions([at(1, 20), at(1, 20, 10), at(1, 20, 25), at(2, 9)])
        XCTAssertEqual(s.count, 2)
        XCTAssertEqual(s[0].end, at(1, 20, 25))
    }

    func testNoPatternYetMeansADay() {
        let next = planner.nextCheckIn(messageTimes: [at(1, 20)])
        XCTAssertEqual(next, at(2, 20))
    }

    func testDailyChatterIsCheckedOnSoonAfterMissingTheirUsualTime() {
        // Chats every evening at 20:00 for a week.
        let times = (1...7).map { at($0, 20) }
        let next = planner.nextCheckIn(messageTimes: times)!
        // Usual gap is 24h; she texts 36h after the last chat (8am on day 9 is 36h after day 7 20:00).
        XCTAssertEqual(next, at(9, 8))
    }

    func testFrequentChatterGetsAShorterWait() {
        // Every 3 hours through the day.
        let times = [at(1, 9), at(1, 12), at(1, 15), at(1, 18), at(1, 21)]
        let next = planner.nextCheckIn(messageTimes: times)!
        // Gap 3h: max(4.5h, 5h, 4h) = 5h after 21:00 = 02:00, moved to 08:00.
        XCTAssertEqual(next, at(2, 8))
    }

    func testNightOwlsCanBeTextedAtNight() {
        let times = [at(1, 2), at(2, 2), at(3, 2), at(4, 2)]
        let next = planner.nextCheckIn(messageTimes: times)!
        XCTAssertEqual(calendar.component(.hour, from: next), 14)  // 36h after 02:00 on day 4
        let night = planner.outOfQuietHours(at(5, 2), active: planner.activeHours(times))
        XCTAssertEqual(night, at(5, 2))
    }

    func testWaitIsCapped() {
        let times = [at(1, 12), at(11, 12), at(21, 12)]
        let next = planner.nextCheckIn(messageTimes: times)!
        XCTAssertEqual(next.timeIntervalSince(at(21, 12)), CheckInPlanner.maxWait)
    }

    func testCheckInLinesAvoidRepeats() {
        let first = CheckInLines.line(
            name: "Sam", since: 3600, at: at(1, 15), avoiding: [], calendar: calendar, random: { 0 })
        XCTAssertTrue(first.contains("sam"))
        let second = CheckInLines.line(
            name: "Sam", since: 3600, at: at(1, 15), avoiding: [first], calendar: calendar, random: { 0 })
        XCTAssertNotEqual(first, second)
        let longGone = CheckInLines.line(
            name: nil, since: 4 * 24 * 3600, at: at(1, 15), avoiding: [], calendar: calendar, random: { 0 })
        XCTAssertEqual(longGone, "it's been a few days. everything ok?")
    }
}
