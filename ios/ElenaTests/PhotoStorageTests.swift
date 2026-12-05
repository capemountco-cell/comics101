import XCTest
@testable import Elena

final class PhotoStorageTests: XCTestCase {
    func testSaveLoadAndDelete() throws {
        let storage = PhotoStorage(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
        defer { storage.deleteAll() }
        let id = UUID()
        let name = try storage.save(Data([7, 8, 9]), id: id)
        XCTAssertEqual(name, "\(id.uuidString).jpg")
        XCTAssertEqual(storage.load(name), Data([7, 8, 9]))
        XCTAssertEqual(storage.all(), [name])
        storage.delete(name)
        XCTAssertNil(storage.load(name))
    }

    func testBundledCollageIsInTheApp() {
        XCTAssertEqual(Bundled.collage.count, 12)
        XCTAssertNotNil(Bundled.image(Bundled.collage[0]))
    }
}
