import CommonCrypto
import CryptoKit
import Foundation
import Security

/// AES-256-GCM sealing (random 12-byte nonce, no AAD), like the web vaults.
enum Seal {
    static func seal(_ data: Data, key: SymmetricKey) throws -> Data {
        guard let combined = try AES.GCM.seal(data, using: key).combined else {
            throw VaultError.crypto
        }
        return combined
    }

    static func open(_ data: Data, key: SymmetricKey) throws -> Data {
        try AES.GCM.open(AES.GCM.SealedBox(combined: data), using: key)
    }

    static func randomBytes(_ count: Int) -> Data {
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return Data(bytes)
    }
}

/// A pattern's key and vault id: PBKDF2-SHA256 over "elena-pattern:<dots joined by ->", the
/// device salt, 310,000 iterations, 64 bytes. Bytes 0-31 are the key, 32-47 (hex) the vault id.
enum PatternKey {
    static let iterations: UInt32 = 310_000

    static func derive(_ dots: [Int], salt: Data) -> (key: SymmetricKey, id: String) {
        let input = "elena-pattern:" + dots.map(String.init).joined(separator: "-")
        let password = Array(input.utf8)
        var out = [UInt8](repeating: 0, count: 64)
        salt.withUnsafeBytes { saltPtr in
            _ = CCKeyDerivationPBKDF(
                CCPBKDFAlgorithm(kCCPBKDF2),
                password.map { Int8(bitPattern: $0) }, password.count,
                saltPtr.bindMemory(to: UInt8.self).baseAddress, salt.count,
                CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), iterations,
                &out, out.count)
        }
        let key = SymmetricKey(data: Data(out[0..<32]))
        let id = out[32..<48].map { String(format: "%02x", $0) }.joined()
        return (key, id)
    }
}

/// Small Keychain wrapper for the device key and wallet id. Readable after first unlock so
/// background refresh (her check-ins) can work while the phone is locked.
enum Keychain {
    static let service = "co.capemount.elena"

    static func get(_ account: String) -> Data? {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess else { return nil }
        return item as? Data
    }

    @discardableResult
    static func set(_ data: Data, for account: String) -> Bool {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(q as CFDictionary)
        var add = q
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }

    static func delete(_ account: String) {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(q as CFDictionary)
    }
}
