import Foundation

/// Fixed text and numbers shared with the web app (src/lib/character.ts, coins.ts, companion.ts).
enum Companion {
    static let defaultName = "Elena"
    static let tagline = "Photographer. Night owl. Terrible at sleeping, great at listening."
    static let opener =
        "hey you 🙂 finally. i was starting to think you'd forgotten about me. how's your day been?"
    static let askPhoto = "send me a pic of what you're up to right now 📸"
    static let askSimilar = "send me another one like that last pic 📸 same vibe, new pose"
    static let recentWindow = 30
    static let summarizeAt = 20
    static let personalHint: TimeInterval = 60
    static let callsFree = true
    static let outOfCredits = "She's unavailable right now. Try again in a little while."

    /// Context for /api/chat: the last 30 messages plus older unsummarized ones once there are 20.
    static func buildContext(_ messages: [StoredMessage]) -> (history: [Turn], toSummarize: [StoredMessage]) {
        let recent = messages.suffix(recentWindow)
        let older = messages.dropLast(recentWindow).filter { $0.summarized != true }
        return (
            recent.map { Turn(role: $0.role, content: $0.content) },
            older.count >= summarizeAt ? Array(older.prefix(60)) : []
        )
    }

    /// True when a memory is about the user rather than about her.
    static func isAboutUser(content: String, about: String?, herNames: [String]) -> Bool {
        if let about { return about == "user" }
        let first = content.trimmingCharacters(in: .whitespacesAndNewlines)
            .split(whereSeparator: { !$0.isLetter && !$0.isNumber && $0 != "_" }).first
            .map(String.init)?.lowercased() ?? ""
        var names = Set(herNames.filter { !$0.isEmpty }.map { $0.lowercased() })
        names.formUnion(["she", "her"])
        // Multi-word names: compare the start of the text.
        let lower = content.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        for n in names where n.contains(" ") {
            if lower.hasPrefix(n) {
                let rest = lower.dropFirst(n.count)
                if rest.first.map({ !$0.isLetter && !$0.isNumber }) ?? true { return false }
            }
        }
        return !names.contains(first)
    }

    static func isAboutUser(_ m: StoredMemory, herName: String) -> Bool {
        isAboutUser(content: m.content, about: m.about, herNames: [herName, defaultName])
    }

    /// The call / voicemail context (callContext in the web).
    static func callContext(
        persona: Persona, summary: String, memories: [StoredMemory], messages: [StoredMessage],
        userName: String?
    ) -> (context: [String: Any], variables: [String: String]) {
        let herName = persona.name.isEmpty ? defaultName : persona.name
        let mems = memories.filter { isAboutUser($0, herName: herName) }
            .sorted { $0.importance != $1.importance ? $0.importance > $1.importance : $0.createdAt > $1.createdAt }
            .prefix(20).map(\.content)
        let recent = messages
            .filter { !$0.content.isEmpty && $0.photoId == nil && $0.audioId == nil && !$0.content.hasPrefix("📞") }
            .suffix(12)
            .map { "\($0.role == .user ? "Him" : herName): \(String($0.content.prefix(300)))" }
        return (
            [
                "herName": herName,
                "userName": userName?.trimmingCharacters(in: .whitespaces) ?? "",
                "memories": Array(mems),
                "summary": summary,
                "recent": Array(recent),
            ],
            [
                "her_name": herName,
                "her_age": String(persona.age),
                "her_look": persona.appearance,
                "her_personality": persona.personality,
            ]
        )
    }

    static func callCost(seconds: Int, perMinute: Int = 10) -> Int {
        seconds > 0 ? Int((Double(seconds) / 60).rounded(.up)) * perMinute : 0
    }

    static func clock(_ seconds: Int) -> String {
        String(format: "%d:%02d", seconds / 60, seconds % 60)
    }

    /// A call log line, e.g. "📞 Voice call · 2:05 · 30 coins (free in preview) (Hope voice)".
    static func callLog(seconds: Int, perMinute: Int, voiceName: String) -> String {
        let free = callsFree ? " (free in preview)" : ""
        return "📞 Voice call · \(clock(seconds)) · \(callCost(seconds: seconds, perMinute: perMinute)) coins\(free) (\(voiceName) voice)"
    }

    /// Parses a call log line into its length and voice.
    static func parseCallLog(_ content: String) -> (length: String, voice: String?)? {
        guard content.hasPrefix("📞 Voice call · ") else { return nil }
        let rest = content.dropFirst("📞 Voice call · ".count)
        let length = String(rest.prefix { $0.isNumber || $0 == ":" })
        guard length.contains(":") else { return nil }
        var voice: String?
        if let open = content.range(of: "(", options: .backwards),
            let close = content.range(of: " voice)", options: .backwards), open.upperBound <= close.lowerBound
        {
            voice = String(content[open.upperBound..<close.lowerBound])
        }
        return (length, voice)
    }

    /// The name for her handwritten note: letters, marks, spaces, . ' ’ -; 1–20 characters.
    static func cleanNoteName(_ raw: String) -> String? {
        let kept = raw.precomposedStringWithCanonicalMapping.unicodeScalars.filter {
            CharacterSet.letters.contains($0) || CharacterSet.nonBaseCharacters.contains($0)
                || " .'’-".unicodeScalars.contains($0)
        }
        let name = String(String.UnicodeScalarView(kept))
            .split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        guard !name.isEmpty, name.count <= 20, name.contains(where: { $0.isLetter }) else { return nil }
        return name
    }
}

/// Scenes for personal orders (PERSONAL_SCENES).
struct PersonalScene: Identifiable, Hashable {
    let id: String
    let label: String
    let emoji: String

    static let all: [PersonalScene] = [
        .init(id: "cafe", label: "Café date", emoji: "☕"),
        .init(id: "beach", label: "Beach sunset", emoji: "🌅"),
        .init(id: "night-out", label: "Night out", emoji: "🍸"),
        .init(id: "mirror", label: "Mirror selfie", emoji: "🪞"),
        .init(id: "kitchen", label: "Cooking for you", emoji: "🍝"),
        .init(id: "rooftop", label: "City rooftop", emoji: "🌃"),
        .init(id: "custom", label: "Your idea", emoji: "✨"),
    ]
}

// MARK: Voicemails (src/lib/voicemail.ts)

enum Voicemails {
    static let firstMs: Double = 12 * 3600 * 1000
    static let minGapMs: Double = 10 * 3600 * 1000
    static let maxGapMs: Double = 30 * 3600 * 1000
    static let maxCatchUp = 3
    static let free = 3
    static let bonus = 2

    static func limit(_ s: VoicemailState) -> Int { free + (s.bonus == true ? bonus : 0) }
    static func bonusAvailable(_ s: VoicemailState) -> Bool { s.bonus != true && s.items.count >= free }

    static func gap(_ rand: () -> Double) -> Double { minGapMs + (rand() * (maxGapMs - minGapMs)).rounded(.down) }

    static func afterCall(_ s: VoicemailState, now: Double) -> VoicemailState {
        guard s.firstCallAt == nil else { return s }
        var n = s
        n.firstCallAt = now
        n.nextAt = now + firstMs
        return n
    }

    static func afterPurchase(_ s: VoicemailState, now: Double, rand: () -> Double = { .random(in: 0..<1) }) -> VoicemailState {
        guard s.bonus != true else { return s }
        var n = s
        n.bonus = true
        if s.firstCallAt != nil && s.nextAt == nil { n.nextAt = now + gap(rand) }
        return n
    }

    static func deliverDue(
        _ s: VoicemailState, now: Double, rand: () -> Double = { .random(in: 0..<1) },
        newId: () -> String = { UUID().uuidString.lowercased() }
    ) -> (state: VoicemailState, added: Int) {
        guard let start = s.nextAt, start <= now else { return (s, 0) }
        let lim = limit(s)
        var items = s.items
        var nextAt: Double? = start
        var added = 0
        while let n = nextAt, n <= now, added < maxCatchUp, items.count < lim {
            items.append(Voicemail(id: newId(), at: n, seconds: 14 + Int(rand() * 24)))
            added += 1
            nextAt = n + gap(rand)
        }
        if items.count >= lim { nextAt = nil }
        else if let n = nextAt, n <= now { nextAt = now + gap(rand) }
        var out = s
        out.items = items
        out.nextAt = nextAt
        return (out, added)
    }

    static let enUS = Locale(identifier: "en_US")

    /// "Tuesday evening" / "Tuesday, late at night".
    static func whenLabel(_ at: Double, calendar: Calendar = .current) -> String {
        let d = Date(timeIntervalSince1970: at / 1000)
        let f = DateFormatter()
        f.locale = enUS
        f.timeZone = calendar.timeZone
        f.dateFormat = "EEEE"
        let day = f.string(from: d)
        let h = calendar.component(.hour, from: d)
        if h < 5 { return "\(day), late at night" }
        let part = h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night"
        return "\(day) \(part)"
    }

    /// "9:41 PM" today, "Yesterday", a weekday within 6 days, else "Dec 5".
    static func listTime(_ at: Double, now: Double, calendar: Calendar = .current) -> String {
        let d = Date(timeIntervalSince1970: at / 1000)
        let startOfToday = calendar.startOfDay(for: Date(timeIntervalSince1970: now / 1000)).timeIntervalSince1970 * 1000
        let day: Double = 24 * 3600 * 1000
        let f = DateFormatter()
        f.locale = enUS
        f.timeZone = calendar.timeZone
        if at >= startOfToday { f.dateFormat = "h:mm a" }
        else if at >= startOfToday - day { return "Yesterday" }
        else if at >= startOfToday - 6 * day { f.dateFormat = "EEEE" }
        else { f.dateFormat = "MMM d" }
        return f.string(from: d)
    }
}

// MARK: Photo progress (src/lib/progress.ts)

struct PhotoProgressState: Equatable {
    var attempt = 1
    var expectMs: Double = 16000
    var startedAt = Date()
    var base: Double = 0
    var done = false

    func percent(at now: Date = Date()) -> Double {
        if done { return 100 }
        let t = max(0, now.timeIntervalSince(startedAt) * 1000) / expectMs
        let ceiling: Double = attempt > 1 ? 99 : 95
        return base + (ceiling - base) * (1 - exp(-2.5 * t))
    }

    func next(attempt: Int, expectMs: Double, now: Date = Date()) -> PhotoProgressState {
        PhotoProgressState(attempt: attempt, expectMs: expectMs, startedAt: now, base: percent(at: now), done: false)
    }
}

// MARK: Pattern lock geometry (src/lib/pattern.ts)

enum Pattern {
    static let grid = 5
    static let minDots = 4

    static func row(_ d: Int) -> Int { d / grid }
    static func col(_ d: Int) -> Int { d % grid }

    private static func gcd(_ a: Int, _ b: Int) -> Int { b == 0 ? abs(a) : gcd(b, a % b) }

    /// Adds `next`, first adding any unused dots exactly on the line from the last dot.
    static func extend(_ pattern: [Int], with next: Int) -> [Int] {
        if pattern.contains(next) { return pattern }
        guard let last = pattern.last else { return [next] }
        let dr = row(next) - row(last), dc = col(next) - col(last)
        let steps = gcd(dr, dc)
        var out = pattern
        if steps > 1 {
            for i in 1..<steps {
                let between = (row(last) + dr / steps * i) * grid + col(last) + dc / steps * i
                if !out.contains(between) { out.append(between) }
            }
        }
        out.append(next)
        return out
    }
}
