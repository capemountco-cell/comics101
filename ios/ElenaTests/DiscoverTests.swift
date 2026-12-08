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
        XCTAssertEqual(next.map(\.persona.name), ["Mila", "Ines", "Saga", "Tiana", "Xiu", "Nisha", "Zuri", "Isha", "Jade", "Nia", "Anika"])
    }

    func testCardLocationsMatchTheWebApp() {
        let next = Discover.buildDeck(seed: 4242, filters: [:], from: 12)
        XCTAssertEqual(next.map { Discover.tags($0.persona).1 },
                       ["Dublin, Ireland", "ON, Canada", "Barcelona, Spain", "FL, USA", "NY, USA", "CA, USA", "Berlin, Germany", "CO, USA", "GA, USA", "GA, USA", "Amsterdam, NL"])
        XCTAssertEqual(Discover.location(.default), "Lisbon, Portugal")
    }

    func testAgesMatchTheWebApp() {
        let next = Discover.buildDeck(seed: 4242, filters: [:], from: 12)
        XCTAssertEqual(next.map(\.persona.age), [27, 29, 20, 40, 20, 24, 21, 29, 32, 25, 29])
        XCTAssertEqual(Persona.default.age, 27)
    }

    func testJewelryMatchesTheWebAppAndNeverRepeatsInADeck() {
        XCTAssertEqual(Persona.jewelryFor("Isha").text,
                       "always wears pearl studs set in silver, one in each earlobe plus a small silver ring through the middle of her right ear, nothing else on her ears; no necklace")
        XCTAssertEqual(Persona.jewelryFor(" lena ").text,
                       "always wears gold tassel earrings, in her left earlobe only, her right ear bare; a delicate gold chain with a tiny crescent-moon pendant; a gold tennis bracelet")
        for seed in UInt32(1)...UInt32(100) {
            let ears = Discover.buildDeck(seed: seed, filters: [:], defaultName: "Elena").map { Persona.jewelryFor($0.persona.name).ears }
            XCTAssertEqual(Set(ears).count, ears.count, "seed \(seed)")
        }
    }

    func testOutfitsMatchTheWebAppAndNeverRepeatInADeck() {
        let first = Discover.buildDeck(seed: 4242, filters: [:], from: 12)[0].persona
        XCTAssertEqual(Discover.outfitsOf(first), ["a dusty-blue oversized chunky hoodie and flared lounge pants", "an oat slouchy off-shoulder sweatshirt and sweat shorts"])
        for seed in UInt32(1)...UInt32(100) {
            let outfits = Discover.buildDeck(seed: seed, filters: [:]).flatMap { Discover.outfitsOf($0.persona) }
            XCTAssertEqual(Set(outfits).count, outfits.count, "seed \(seed)")
        }
    }
}
