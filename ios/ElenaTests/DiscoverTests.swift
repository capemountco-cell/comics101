import XCTest
@testable import Elena

final class DiscoverTests: XCTestCase {
    func testDeckHasElevenWomenWithOwnNamesAndVoices() {
        let deck = Discover.buildDeck(seed: 12345, filters: [:], defaultName: "Elena")
        XCTAssertEqual(deck.count, Discover.deckSize - 1)
        XCTAssertEqual(Set(deck.map(\.persona.name)).count, deck.count)
        XCTAssertFalse(deck.map(\.persona.name).contains("Elena"))
        XCTAssertEqual(Set(deck.map(\.voice)).count, deck.count)
        XCTAssertFalse(deck.map(\.voice).contains(Voices.defaultId))
        for c in deck { XCTAssertEqual(c.persona[.relationship], "stranger") }
    }

    func testSameSeedSameDeckAndFiltersKept() {
        XCTAssertEqual(Discover.buildDeck(seed: 7, filters: [:]), Discover.buildDeck(seed: 7, filters: [:]))
        let deck = Discover.buildDeck(seed: 99, filters: [.ethnicity: "latina", .hairColor: "auburn"])
        for c in deck {
            XCTAssertEqual(c.persona[.ethnicity], "latina")
            XCTAssertEqual(c.persona[.hairColor], "auburn")
        }
    }

    func testCustomizationVoiceIsOptionalInOldSaves() throws {
        let old = #"{"persona":{"name":"Elena"},"portraits":[]}"#.data(using: .utf8)!
        let c = try JSONDecoder().decode(Customization.self, from: old)
        XCTAssertNil(c.voice)
        XCTAssertEqual(Voices.name(nil), "Hope")
        XCTAssertEqual(Voices.name("DFsSziEcElk6CchtHxRP"), "Olivia")
    }
}
