import SwiftData
import XCTest
@testable import Elena

/// A stand-in for the server that records what it was sent.
private final class FakeService: ElenaService {
    var reply = ChatReply(text: "hey you", photo: nil)
    var photoOutcome: PhotoOutcome = .failed(text: "nope")
    var chatError: Error?
    private(set) var chatInputs: [ChatInput] = []
    private(set) var photoRequests: [PhotoRequest] = []

    func chat(_ input: ChatInput) async throws -> ChatReply {
        chatInputs.append(input)
        if let chatError { throw chatError }
        return reply
    }

    func photo(_ request: PhotoRequest, history: [Turn]) async throws -> PhotoOutcome {
        photoRequests.append(request)
        return photoOutcome
    }
}

@MainActor
final class StoreTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!
    private var photos: PhotoStorage!
    private var service: FakeService!
    private var store: ChatStore!

    override func setUp() async throws {
        container = try ModelContainer(
            for: Message.self, Memory.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        context = ModelContext(container)
        photos = PhotoStorage(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
        service = FakeService()
        store = ChatStore(service: service, photos: photos)
    }

    override func tearDown() async throws {
        photos.deleteAll()
    }

    private let request = PhotoRequest(
        scene: "balcony", outfit: "emerald slip dress", pose: "leaning", framing: "selfie", mood: "cosy")

    func testOpenerIsAddedOnce() {
        store.ensureOpener(in: context)
        store.ensureOpener(in: context)
        let all = store.allMessages(in: context)
        XCTAssertEqual(all.count, 1)
        XCTAssertEqual(all.first?.text, Conversation.opener)
        XCTAssertFalse(all.first!.isUser)
    }

    func testSendStoresBothSidesAndSendsHistoryNameAndMemories() async {
        store.ensureOpener(in: context)
        context.insert(Memory(content: "works night shifts"))
        await store.send("  hi there ", userName: "Sam", in: context)

        let all = store.allMessages(in: context)
        XCTAssertEqual(all.map(\.text), [Conversation.opener, "hi there", "hey you"])
        let input = service.chatInputs.first
        XCTAssertEqual(input?.message, "hi there")
        XCTAssertEqual(input?.userName, "Sam")
        XCTAssertEqual(input?.memories, ["works night shifts"])
        XCTAssertEqual(input?.history, [Turn(role: "assistant", content: Conversation.opener)])
        XCTAssertFalse(store.isTyping)
    }

    func testEmptyMessagesAreNotSent() async {
        await store.send("   ", userName: nil, in: context)
        XCTAssertTrue(service.chatInputs.isEmpty)
        XCTAssertTrue(store.allMessages(in: context).isEmpty)
    }

    func testAPhotoIsSavedToDisk() async throws {
        let bytes = Data([0xFF, 0xD8, 0xFF, 9, 9, 9])
        service.reply = ChatReply(text: "ok ok", photo: request)
        service.photoOutcome = .photo(bytes, caption: "[photo: selfie, emerald slip dress, balcony]", note: nil)

        await store.send("pic?", userName: nil, in: context)

        let photo = try XCTUnwrap(store.allMessages(in: context).first { $0.messageKind == .photo })
        XCTAssertEqual(photo.caption, "[photo: selfie, emerald slip dress, balcony]")
        XCTAssertEqual(photos.load(try XCTUnwrap(photo.photoFile)), bytes)
        XCTAssertEqual(service.photoRequests, [request])
        // Her next message knows what she sent.
        let turns = Conversation.turns(from: store.allMessages(in: context).map(\.snapshot))
        XCTAssertEqual(turns.last, Turn(role: "assistant", content: "[photo: selfie, emerald slip dress, balcony]"))
    }

    func testAFailedPhotoCanBeRetried() async throws {
        service.reply = ChatReply(text: "", photo: request)
        service.photoOutcome = .failed(text: "camera glitch")
        await store.send("pic?", userName: nil, in: context)

        let failed = try XCTUnwrap(store.allMessages(in: context).first { $0.messageKind == .failedPhoto })
        XCTAssertEqual(failed.text, "camera glitch")

        service.photoOutcome = .photo(Data([1, 2, 3]), caption: "[photo: retry]", note: "close enough?")
        await store.retry(failed, in: context)

        XCTAssertEqual(failed.messageKind, .photo)
        XCTAssertEqual(service.photoRequests.count, 2)
        XCTAssertEqual(store.allMessages(in: context).last?.text, "close enough?")
    }

    func testServerErrorsAreShown() async {
        service.chatError = APIError.server(status: 429, message: "Slow down a little.")
        await store.send("hello", userName: nil, in: context)
        XCTAssertEqual(store.errorMessage, "Slow down a little.")
        XCTAssertEqual(store.allMessages(in: context).map(\.text), ["hello"])
    }

    func testClearRemovesMessagesAndPhotos() async throws {
        service.reply = ChatReply(text: "here", photo: request)
        service.photoOutcome = .photo(Data([1]), caption: "[photo: x]", note: nil)
        await store.send("pic?", userName: nil, in: context)
        XCTAssertFalse(photos.all().isEmpty)

        store.clear(in: context)

        XCTAssertTrue(photos.all().isEmpty)
        XCTAssertEqual(store.allMessages(in: context).map(\.text), [Conversation.opener])
    }
}
