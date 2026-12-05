import Foundation
import UIKit

/// Her photos, saved as JPEG files in the app's Documents/Photos folder.
struct PhotoStorage {
    let directory: URL

    static let shared = PhotoStorage(
        directory: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Photos", isDirectory: true))

    /// Saves the bytes and returns the file name to store with the message.
    func save(_ data: Data, id: UUID = UUID()) throws -> String {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let name = "\(id.uuidString).jpg"
        try data.write(to: url(for: name), options: .atomic)
        return name
    }

    func url(for name: String) -> URL {
        directory.appendingPathComponent(name)
    }

    func load(_ name: String) -> Data? {
        try? Data(contentsOf: url(for: name))
    }

    func image(_ name: String) -> UIImage? {
        load(name).flatMap(UIImage.init(data:))
    }

    func delete(_ name: String) {
        try? FileManager.default.removeItem(at: url(for: name))
    }

    func deleteAll() {
        try? FileManager.default.removeItem(at: directory)
    }

    /// The file names currently saved.
    func all() -> [String] {
        (try? FileManager.default.contentsOfDirectory(atPath: directory.path))?.sorted() ?? []
    }
}

/// The bundled photos of her (the landing collage), used before she has sent any.
enum Bundled {
    static let collage: [String] = (1...12).map { String(format: "collage-%02d", $0) }

    static func image(_ name: String) -> UIImage? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "jpg") else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}
