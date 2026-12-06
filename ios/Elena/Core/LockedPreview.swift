import UIKit

/// A locked photo's preview: the server's few RGB pixels as a tiny PNG (the card scales and blurs
/// it), or a plain dark gradient when there is no preview.
enum LockedPreview {
    static func png(rgbBase64: String, width: Int, height: Int) -> Data {
        if width > 0, height > 0, let rgb = Data(base64Encoded: rgbBase64), rgb.count == width * height * 3 {
            var rgba = [UInt8](repeating: 255, count: width * height * 4)
            for i in 0..<(width * height) {
                rgba[i * 4] = rgb[i * 3]
                rgba[i * 4 + 1] = rgb[i * 3 + 1]
                rgba[i * 4 + 2] = rgb[i * 3 + 2]
            }
            if let image = makeImage(rgba, width: width, height: height), let data = image.pngData() {
                return data
            }
        }
        // Fallback: two dark pixels over three rows.
        let fallback: [UInt8] = [107, 90, 85, 255, 90, 80, 82, 255,
                                 70, 64, 70, 255, 58, 56, 64, 255,
                                 42, 42, 51, 255, 36, 36, 44, 255]
        return makeImage(fallback, width: 2, height: 3)?.pngData() ?? Data()
    }

    private static func makeImage(_ rgba: [UInt8], width: Int, height: Int) -> UIImage? {
        var bytes = rgba
        // The context draws straight into `bytes`, so it is made and read inside this closure.
        let cg: CGImage? = bytes.withUnsafeMutableBytes { buf in
            CGContext(
                data: buf.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            )?.makeImage()
        }
        return cg.map { UIImage(cgImage: $0) }
    }
}
