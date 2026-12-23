import Foundation

// A port of src/engine.ts. fixtures/strokes.json holds the numbers both must produce.

struct InkPoint: Codable, Equatable {
  var x: Double
  var y: Double
  var time: Double
  var pressure: Double?

  func distance(to other: InkPoint) -> Double {
    hypot(x - other.x, y - other.y)
  }
}

struct Stroke: Codable {
  var color: String
  /// Sent by JS. Not written back.
  var argb: Int32?
  var dotSize: Double
  var minWidth: Double
  var maxWidth: Double
  var compositeOperation: String
  var points: [InkPoint]

  static let erase = "destination-out"
  static let draw = "source-over"

  var erases: Bool { compositeOperation == Stroke.erase }
}

struct Curve {
  var x0, y0, x1, y1, x2, y2, x3, y3: Double
  var startRadius, endRadius: Double

  /// Visits positions along the curve, starting at its first point.
  func forEachDab(_ visit: (_ x: Double, _ y: Double, _ radius: Double) -> Void) {
    let length = hypot(x1 - x0, y1 - y0) + hypot(x2 - x1, y2 - y1) + hypot(x3 - x2, y3 - y2)
    let steps = Int(min(max((length / 1.5).rounded(.up), 1), 400))
    for i in 0...steps {
      let t = Double(i) / Double(steps)
      let u = 1 - t
      let a = u * u * u
      let b = 3 * u * u * t
      let c = 3 * u * t * t
      let d = t * t * t
      visit(
        a * x0 + b * x1 + c * x2 + d * x3,
        a * y0 + b * y1 + c * y2 + d * y3,
        startRadius + (endRadius - startRadius) * t
      )
    }
  }
}

struct CurveBuilder {
  private static let velocityWeight = 0.7

  private let minWidth: Double
  private let maxWidth: Double
  private var window: [InkPoint] = []
  private var velocity = 0.0
  private var radius: Double

  init(minWidth: Double, maxWidth: Double, dotSize: Double) {
    self.minWidth = minWidth
    self.maxWidth = maxWidth
    radius = dotSize
  }

  /// The curve this point completes, if any. It ends one point back.
  mutating func add(_ point: InkPoint) -> Curve? {
    if window.isEmpty { window.append(point) }
    window.append(point)
    if window.count > 4 { window.removeFirst() }
    return window.count == 4 ? curve() : nil
  }

  /// The last piece of the stroke. Without it a line stops short of the finger.
  mutating func finish() -> Curve? {
    guard window.count >= 3, let last = window.last else { return nil }
    return add(last)
  }

  private mutating func curve() -> Curve {
    let (p0, p1, p2, p3) = (window[0], window[1], window[2], window[3])
    let c1 = Self.controlPoint(p0, p1, p2, first: true)
    let c2 = Self.controlPoint(p1, p2, p3, first: false)
    let startRadius = radius
    radius = nextRadius(from: p1, to: p2)
    return Curve(
      x0: p1.x, y0: p1.y, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x3: p2.x, y3: p2.y,
      startRadius: startRadius, endRadius: radius
    )
  }

  private mutating func nextRadius(from: InkPoint, to: InkPoint) -> Double {
    if let pressure = to.pressure {
      return minWidth + (maxWidth - minWidth) * min(max(pressure, 0), 1)
    }
    let elapsed = to.time - from.time
    let speed = elapsed > 0 ? from.distance(to: to) / elapsed : 0
    velocity = Self.velocityWeight * speed + (1 - Self.velocityWeight) * velocity
    return max(maxWidth / (velocity + 1), minWidth)
  }

  private static func controlPoint(_ a: InkPoint, _ b: InkPoint, _ c: InkPoint, first: Bool) -> (x: Double, y: Double) {
    let l1 = a.distance(to: b)
    let l2 = b.distance(to: c)
    let k = l1 + l2 > 0 ? l2 / (l1 + l2) : 0
    let m1 = (x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
    let m2 = (x: (b.x + c.x) / 2, y: (b.y + c.y) / 2)
    let tx = b.x - (m2.x + (m1.x - m2.x) * k)
    let ty = b.y - (m2.y + (m1.y - m2.y) * k)
    return first ? (m2.x + tx, m2.y + ty) : (m1.x + tx, m1.y + ty)
  }
}

struct PadSize: Equatable {
  var width: Double
  var height: Double

  var isEmpty: Bool { width <= 0 || height <= 0 }
}

struct Fit: Equatable {
  var scale: Double
  var dx: Double
  var dy: Double

  static let identity = Fit(scale: 1, dx: 0, dy: 0)

  /// Centres `content` inside `box` at the largest size that shows all of it.
  static func inside(_ content: PadSize, _ box: PadSize) -> Fit {
    if content.isEmpty || box.isEmpty { return .identity }
    let scale = min(box.width / content.width, box.height / content.height)
    return Fit(
      scale: scale,
      dx: (box.width - content.width * scale) / 2,
      dy: (box.height - content.height * scale) / 2
    )
  }

  var inverted: Fit { Fit(scale: 1 / scale, dx: -dx / scale, dy: -dy / scale) }
}

extension Stroke {
  var curves: [Curve] {
    var builder = CurveBuilder(minWidth: minWidth, maxWidth: maxWidth, dotSize: dotSize)
    var curves = points.compactMap { builder.add($0) }
    if let last = builder.finish() { curves.append(last) }
    return curves
  }

  func mapped(_ fit: Fit) -> Stroke {
    if fit == .identity { return self }
    var copy = self
    copy.dotSize *= fit.scale
    copy.minWidth *= fit.scale
    copy.maxWidth *= fit.scale
    copy.points = points.map {
      InkPoint(x: $0.x * fit.scale + fit.dx, y: $0.y * fit.scale + fit.dy, time: $0.time, pressure: $0.pressure)
    }
    return copy
  }
}
