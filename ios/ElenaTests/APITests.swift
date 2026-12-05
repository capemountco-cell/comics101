import XCTest
@testable import Elena

final class APITests: XCTestCase {
    func testDecodesAReplyWithAPhoto() throws {
        let json = """
            {"text":"one sec","photo":{"scene":"my kitchen","outfit":"red wrap dress","pose":"smiling",
            "framing":"selfie","mood":"playful"}}
            """
        let reply = try ElenaAPI.decodeChat(Data(json.utf8))
        XCTAssertEqual(reply.text, "one sec")
        XCTAssertEqual(reply.photo?.outfit, "red wrap dress")
        XCTAssertEqual(reply.photo?.framing, "selfie")
    }

    func testDecodesAPlainReply() throws {
        let reply = try ElenaAPI.decodeChat(Data(#"{"text":"hey"}"#.utf8))
        XCTAssertEqual(reply, ChatReply(text: "hey", photo: nil))
    }

    func testRejectsAMalformedReply() {
        XCTAssertThrowsError(try ElenaAPI.decodeChat(Data("nope".utf8))) { error in
            XCTAssertEqual(error as? APIError, .badResponse)
        }
    }

    func testDecodesAPhoto() throws {
        let bytes = Data([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3])
        let json = #"{"base64":"\#(bytes.base64EncodedString())","caption":"[photo: selfie]","note":"close enough?"}"#
        let outcome = try ElenaAPI.decodePhoto(Data(json.utf8))
        XCTAssertEqual(outcome, .photo(bytes, caption: "[photo: selfie]", note: "close enough?"))
    }

    func testDecodesAFailedPhoto() throws {
        let outcome = try ElenaAPI.decodePhoto(Data(#"{"failed":true,"text":"camera glitch"}"#.utf8))
        XCTAssertEqual(outcome, .failed(text: "camera glitch"))
    }

    func testRejectsAPhotoWithoutImageData() {
        XCTAssertThrowsError(try ElenaAPI.decodePhoto(Data(#"{"caption":"x"}"#.utf8)))
        XCTAssertThrowsError(try ElenaAPI.decodePhoto(Data(#"{"base64":"!!!"}"#.utf8)))
    }

    func testServerErrorMessages() {
        XCTAssertEqual(ElenaAPI.errorMessage(Data(#"{"error":"Slow down a little."}"#.utf8)), "Slow down a little.")
        XCTAssertEqual(
            ElenaAPI.errorMessage(Data("<html>".utf8)),
            "She can't reply right now. Try again in a minute.")
    }

    func testDeviceIDIsStable() {
        let defaults = UserDefaults(suiteName: "test-\(UUID().uuidString)")!
        let first = DeviceID.current(defaults)
        XCTAssertFalse(first.isEmpty)
        XCTAssertEqual(DeviceID.current(defaults), first)
    }
}
