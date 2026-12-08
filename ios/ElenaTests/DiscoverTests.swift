import XCTest
@testable import Elena

final class DiscoverTests: XCTestCase {
    func testDeckHasElevenWomenWithOwnNamesAllInHopesVoice() {
        let deck = Discover.buildDeck(seed: 12345, filters: [:], defaultName: "Elena")
        XCTAssertEqual(deck.count, Discover.deckSize - 1)
        XCTAssertEqual(Set(deck.map(\.persona.name)).count, deck.count)
        XCTAssertFalse(deck.map(\.persona.name).contains("Elena"))
        XCTAssertTrue(deck.allSatisfy { $0.voice == Voices.defaultId })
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
        XCTAssertEqual(Voices.name("DFsSziEcElk6CchtHxRP"), "Hope")
    }

    func testLaterBatchesContinueTheDeckLikeTheWebApp() {
        let next = Discover.buildDeck(seed: 4242, filters: [:], from: 12)
        XCTAssertEqual(next.count, Discover.batchSize)
        XCTAssertEqual(next.first?.id, "39u-12")
        XCTAssertEqual(next.map(\.persona.name), ["Aria", "Ines", "Elsa", "Tiana", "Rin", "Nisha", "Zuri", "Kavya", "Jade", "Kayla", "Riya"])
    }

    func testCardLocationsMatchTheWebApp() {
        let next = Discover.buildDeck(seed: 4242, filters: [:], from: 12)
        XCTAssertEqual(next.map { Discover.tags($0.persona).1 },
                       ["CA, USA", "ON, Canada", "NY, USA", "FL, USA", "NY, USA", "LA, USA", "Berlin, Germany", "TX, USA", "Barcelona, Spain", "TN, USA", "IL, USA"])
        XCTAssertEqual(Discover.location(.default), "Lisbon, Portugal")
    }

    func testAgesMatchTheWebApp() {
        let next = Discover.buildDeck(seed: 4242, filters: [:], from: 12)
        XCTAssertEqual(next.map(\.persona.age), [26, 29, 24, 40, 22, 24, 21, 28, 32, 28, 25])
        XCTAssertEqual(Persona.default.age, 27)
    }
}
