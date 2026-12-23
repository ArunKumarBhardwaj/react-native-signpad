import UIKit

struct ExportOptions: Decodable {
  let jpeg: Bool
  let quality: Double
  let scale: Double
  let trim: Bool
  let file: Bool
  let background: Bool
  let clearAfter: Bool
}

/// What was on the pad when the export was asked for.
struct ExportSource {
  let state: InkState
  let background: PadImage?
  let padColor: CGColor
  let size: PadSize
  let fit: Fit
  let density: Double
}

enum Exporter {
  private static let maxSide = 4096.0

  /// An empty string when there is nothing to see. Call off the main thread.
  static func export(_ source: ExportSource, _ options: ExportOptions) throws -> String {
    let size = source.size
    if size.isEmpty { throw SignpadError("The signature pad has no size yet") }
    if source.state.isEmpty { return "" }

    let wanted = options.scale > 0 ? options.scale : source.density
    let scale = min(wanted, maxSide / max(size.width, size.height))
    let width = max(Int((size.width * scale).rounded()), 1)
    let height = max(Int((size.height * scale).rounded()), 1)
    let noMemory = SignpadError("Not enough memory to export the signature")

    guard let ink = InkRenderer.makeContext(width: width, height: height) else { throw noMemory }
    InkRenderer.draw(source.state, in: ink, size: size, fit: source.fit, density: scale)
    guard let drawn = inkBounds(ink) else { return "" }
    let crop = options.trim ? drawn : CGRect(x: 0, y: 0, width: width, height: height)

    guard
      let out = InkRenderer.makeContext(width: Int(crop.width), height: Int(crop.height)),
      let inkImage = ink.makeImage()
    else { throw noMemory }
    let everything = CGRect(origin: .zero, size: crop.size)
    // JPEG has no transparency: without this, empty areas come out black.
    if options.jpeg {
      out.setFillColor(.argb(-1))
      out.fill(everything)
    }
    out.setFillColor(source.padColor)
    out.fill(everything)
    out.translateBy(x: -crop.minX, y: -crop.minY)
    if options.background, let background = source.background {
      InkRenderer.draw(
        background.image, in: out, base: source.state.base, size: size, fit: source.fit, density: scale)
    }
    out.translateBy(x: 0, y: CGFloat(height))
    out.scaleBy(x: 1, y: -1)
    out.draw(inkImage, in: CGRect(x: 0, y: 0, width: width, height: height))

    guard let image = out.makeImage().map({ UIImage(cgImage: $0) }),
      let data = options.jpeg ? image.jpegData(compressionQuality: options.quality) : image.pngData()
    else { throw SignpadError("Could not write the signature image") }

    if options.file {
      let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("signpad")
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let file = folder.appendingPathComponent("\(UUID().uuidString).\(options.jpeg ? "jpg" : "png")")
      try data.write(to: file, options: .atomic)
      return file.absoluteString
    }
    return "data:\(options.jpeg ? "image/jpeg" : "image/png");base64,\(data.base64EncodedString())"
  }

  private static func inkBounds(_ context: CGContext) -> CGRect? {
    guard let data = context.data else { return nil }
    let (width, height, stride) = (context.width, context.height, context.bytesPerRow)
    let bytes = data.assumingMemoryBound(to: UInt8.self)
    var (left, right, top, bottom) = (width, -1, -1, -1)
    for y in 0..<height {
      let row = bytes + y * stride
      // Alpha is the last byte of each little-endian BGRA pixel.
      guard let first = (0..<width).first(where: { row[$0 * 4 + 3] != 0 }) else { continue }
      if top < 0 { top = y }
      bottom = y
      left = min(left, first)
      right = max(right, (0..<width).last { row[$0 * 4 + 3] != 0 } ?? first)
    }
    return right < 0 ? nil : CGRect(x: left, y: top, width: right - left + 1, height: bottom - top + 1)
  }
}
