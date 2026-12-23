import UIKit

/// Puts strokes and images in a bitmap. Used for the screen and, on other threads, for exports.
enum InkRenderer {
  /// A bitmap with the origin at the top left and one unit per pixel.
  static func makeContext(width: Int, height: Int) -> CGContext? {
    guard width > 0, height > 0 else { return nil }
    let context = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    )
    context?.translateBy(x: 0, y: CGFloat(height))
    context?.scaleBy(x: 1, y: -1)
    context?.setLineCap(.round)
    context?.interpolationQuality = .high
    return context
  }

  static func draw(_ state: InkState, in context: CGContext, size: PadSize, fit: Fit, density: Double) {
    if let image = state.image {
      draw(image.image, in: context, base: state.base, size: size, fit: fit, density: density)
    }
    for stroke in state.strokes {
      if stroke.isSolid {
        drawSolid(stroke, in: context, fit: fit, density: density)
      } else {
        // One layer per stroke, so see-through ink has no dark joints.
        context.saveGState()
        context.setAlpha(stroke.alpha)
        context.beginTransparencyLayer(auxiliaryInfo: nil)
        drawSolid(stroke, in: context, fit: fit, density: density)
        context.endTransparencyLayer()
        context.restoreGState()
      }
    }
  }

  /// The whole stroke, ignoring its transparency.
  static func drawSolid(_ stroke: Stroke, in context: CGContext, fit: Fit, density: Double) {
    if stroke.points.count == 1 {
      drawDot(stroke, in: context, fit: fit, density: density)
    } else {
      draw(stroke.curves, of: stroke, in: context, fit: fit, density: density)
    }
  }

  static func drawDot(_ stroke: Stroke, in context: CGContext, fit: Fit, density: Double) {
    guard let point = stroke.points.first else { return }
    inPadSpace(context, fit, density) {
      prepare(context, for: stroke)
      let r = stroke.dotSize
      context.fillEllipse(in: CGRect(x: point.x - r, y: point.y - r, width: r * 2, height: r * 2))
    }
  }

  static func draw(_ curves: [Curve], of stroke: Stroke, in context: CGContext, fit: Fit, density: Double) {
    inPadSpace(context, fit, density) {
      prepare(context, for: stroke)
      for curve in curves {
        var previous = CGPoint(x: curve.x0, y: curve.y0)
        curve.forEachDab { x, y, radius in
          let next = CGPoint(x: x, y: y)
          context.setLineWidth(radius * 2)
          context.move(to: previous)
          context.addLine(to: next)
          context.strokePath()
          previous = next
        }
      }
    }
  }

  static func draw(
    _ image: CGImage, in context: CGContext, base: PadSize?, size: PadSize, fit: Fit, density: Double
  ) {
    let target = frame(of: image, base: base, size: size, fit: fit)
    context.saveGState()
    context.scaleBy(x: density, y: density)
    // CGImages are drawn bottom up.
    context.translateBy(x: 0, y: target.minY + target.maxY)
    context.scaleBy(x: 1, y: -1)
    context.draw(image, in: target)
    context.restoreGState()
  }

  /// Where a picture goes, in points.
  static func frame(of image: CGImage, base: PadSize?, size: PadSize, fit: Fit) -> CGRect {
    let natural = PadSize(width: Double(image.width), height: Double(image.height))
    let outer = base == nil ? .identity : fit
    let inner = Fit.inside(natural, outer == .identity ? size : base ?? size)
    return CGRect(
      x: inner.dx * outer.scale + outer.dx,
      y: inner.dy * outer.scale + outer.dy,
      width: natural.width * inner.scale * outer.scale,
      height: natural.height * inner.scale * outer.scale
    )
  }

  private static func prepare(_ context: CGContext, for stroke: Stroke) {
    context.setBlendMode(stroke.erases ? .destinationOut : .normal)
    context.setStrokeColor(stroke.solidColor)
    context.setFillColor(stroke.solidColor)
  }

  private static func inPadSpace(_ context: CGContext, _ fit: Fit, _ density: Double, _ draw: () -> Void) {
    context.saveGState()
    context.scaleBy(x: density, y: density)
    context.translateBy(x: fit.dx, y: fit.dy)
    context.scaleBy(x: fit.scale, y: fit.scale)
    draw()
    context.restoreGState()
  }
}

extension Stroke {
  private var bits: UInt32 { UInt32(bitPattern: argb ?? Int32(bitPattern: 0xFF00_0000)) }

  var alpha: CGFloat { CGFloat(bits >> 24) / 255 }
  var isSolid: Bool { erases || bits >> 24 == 255 }
  var solidColor: CGColor { CGColor.argb(Int32(bitPattern: bits | 0xFF00_0000)) }
}

extension CGColor {
  static func argb(_ value: Int32) -> CGColor {
    let bits = UInt32(bitPattern: value)
    func part(_ shift: UInt32) -> CGFloat { CGFloat((bits >> shift) & 0xFF) / 255 }
    return CGColor(srgbRed: part(16), green: part(8), blue: part(0), alpha: part(24))
  }
}
