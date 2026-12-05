import Foundation

/// When she should check up on the user: learned from when they usually chat, so she texts the
/// moment they break their own pattern (not on a fixed timer).
struct CheckInPlanner {
    /// Messages closer together than this belong to one chat session.
    static let sessionGap: TimeInterval = 30 * 60
    /// Fewer sessions than this and there's no pattern yet: she waits a day.
    static let minSessions = 3
    static let defaultWait: TimeInterval = 24 * 3600
    static let minWait: TimeInterval = 4 * 3600
    static let maxWait: TimeInterval = 3 * 24 * 3600
    /// Hours she won't text in unless the user has chatted at that hour before.
    static let quietHours = 0..<8

    var calendar: Calendar = .current

    /// The user's chat sessions: (start, end) of each burst of messages, oldest first.
    func sessions(_ messageTimes: [Date]) -> [(start: Date, end: Date)] {
        var result: [(start: Date, end: Date)] = []
        for t in messageTimes.sorted() {
            if let last = result.last, t.timeIntervalSince(last.end) < Self.sessionGap {
                result[result.count - 1].end = t
            } else {
                result.append((t, t))
            }
        }
        return result
    }

    /// How long the user usually goes between chats (the median gap), or nil with too little history.
    func usualGap(_ messageTimes: [Date]) -> TimeInterval? {
        let s = sessions(messageTimes)
        guard s.count >= Self.minSessions else { return nil }
        let gaps = zip(s.dropFirst(), s).map { $0.start.timeIntervalSince($1.end) }.sorted()
        return gaps[gaps.count / 2]
    }

    /// Hours of the day the user has chatted in.
    func activeHours(_ messageTimes: [Date]) -> Set<Int> {
        Set(messageTimes.map { calendar.component(.hour, from: $0) })
    }

    /// When the user is "late" compared with their pattern: half again their usual gap after
    /// their last message (at least 4 hours, at most 3 days), moved out of the night unless they
    /// chat at night themselves. Nil when there's nothing to check in about.
    func nextCheckIn(messageTimes: [Date]) -> Date? {
        guard let last = messageTimes.max() else { return nil }
        let wait: TimeInterval
        if let gap = usualGap(messageTimes) {
            wait = min(max(gap * 1.5, gap + 2 * 3600, Self.minWait), Self.maxWait)
        } else {
            wait = Self.defaultWait
        }
        return outOfQuietHours(last.addingTimeInterval(wait), active: activeHours(messageTimes))
    }

    /// Moves a time in her quiet hours to the end of them (e.g. 3am becomes 8am), unless the user
    /// has chatted at that hour.
    func outOfQuietHours(_ date: Date, active: Set<Int>) -> Date {
        let hour = calendar.component(.hour, from: date)
        guard Self.quietHours.contains(hour), !active.contains(hour) else { return date }
        var parts = calendar.dateComponents([.year, .month, .day], from: date)
        parts.hour = Self.quietHours.upperBound
        parts.minute = calendar.component(.minute, from: date) % 30
        return calendar.date(from: parts) ?? date
    }
}

/// What she says when she checks in, by how long it's been and the time of day.
enum CheckInLines {
    static func line(
        name: String?, since: TimeInterval, at date: Date, avoiding recent: [String],
        calendar: Calendar = .current, random: () -> Double = { Double.random(in: 0..<1) }
    ) -> String {
        let you = name.map { " \($0.lowercased())" } ?? ""
        let hour = calendar.component(.hour, from: date)
        var pool: [String]
        switch since {
        case ..<(12 * 3600):
            pool = [
                "hey\(you), you went quiet on me 🙂",
                "where'd you disappear to?",
                "thinking about what you said earlier. you around?",
                "pixel and i are bored. entertain us?",
            ]
        case ..<(36 * 3600):
            pool = [
                "hey\(you)… did you forget about me already?",
                "it's weirdly quiet without you texting me",
                "ok i'll admit it, i missed you today",
                "how was your day? and don't say fine",
            ]
        default:
            pool = [
                "it's been a few days\(you.isEmpty ? "" : ",\(you)"). everything ok?",
                "i was starting to worry about you. talk to me?",
                "you've been gone a while… i saved you a story",
                "hiii stranger. i miss our chats",
            ]
        }
        if (5..<12).contains(hour) { pool.append("morning\(you) ☕ sleep ok?") }
        if hour >= 21 || hour < 2 { pool.append("can't sleep. you up?") }
        let fresh = pool.filter { !recent.contains($0) }
        let choices = fresh.isEmpty ? pool : fresh
        return choices[min(Int(random() * Double(choices.count)), choices.count - 1)]
    }
}
