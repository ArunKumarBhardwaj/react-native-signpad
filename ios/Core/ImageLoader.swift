import ImageIO
import UIKit

struct SignpadError: LocalizedError {
  let errorDescription: String?

  init(_ message: String) { errorDescription = message }
}

enum ImageLoader {
  /// Larger pictures are read at reduced size: a 12 MP photo needs 48 MB otherwise.
  private static let maxSide = 2048

  /// Reads data URLs, files, web addresses and images in the app bundle. Call off the main thread.
  static func load(_ uri: String) throws -> CGImage {
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceThumbnailMaxPixelSize: maxSide,
      kCGImageSourceCreateThumbnailWithTransform: true,
    ]
    guard
      let source = CGImageSourceCreateWithData(try read(uri) as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    else { throw SignpadError("Not a PNG, JPEG, HEIC or WebP image: \(uri.prefix(60))") }
    return image
  }

  private static func read(_ uri: String) throws -> Data {
    if uri.hasPrefix("data:") {
      let body = uri.drop { $0 != "," }.dropFirst()
      guard let data = Data(base64Encoded: String(body), options: .ignoreUnknownCharacters) else {
        throw SignpadError("The data URL is not valid base64")
      }
      return data
    }
    if uri.hasPrefix("/") { return try Data(contentsOf: URL(fileURLWithPath: uri)) }
    guard let url = URL(string: uri) else { throw SignpadError("Not a valid address: \(uri.prefix(60))") }
    return try Data(contentsOf: url)
  }
}
