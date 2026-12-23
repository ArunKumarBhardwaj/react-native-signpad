import CoreGraphics
import Foundation

final class PadImage {
  let uri: String
  let image: CGImage

  init(uri: String, image: CGImage) {
    self.uri = uri
    self.image = image
  }
}

/// Everything on the pad. A value, so undo and background export can hold on to it.
struct InkState {
  var strokes: [Stroke] = []
  var image: PadImage?
  /// The pad size the strokes were drawn at. Nil until something is drawn.
  var base: PadSize?

  var isEmpty: Bool { image == nil && strokes.allSatisfy(\.erases) }
}

/// Undo and redo. Clear is a step like any other, so it can be undone too.
struct InkHistory {
  /// Setting this directly changes the current state without making an undo step.
  var state = InkState()
  private var past: [InkState] = []
  private var future: [InkState] = []

  var canUndo: Bool { !past.isEmpty }
  var canRedo: Bool { !future.isEmpty }

  mutating func push(_ next: InkState) {
    past.append(state)
    future.removeAll()
    state = next
  }

  mutating func undo() -> Bool {
    guard let previous = past.popLast() else { return false }
    future.append(state)
    state = previous
    return true
  }

  mutating func redo() -> Bool {
    guard let next = future.popLast() else { return false }
    past.append(state)
    state = next
    return true
  }
}

/// The JSON that goes to and comes from JS.
struct Drawing: Codable {
  var width: Double?
  var height: Double?
  var image: String?
  var strokes: [Stroke]

  var size: PadSize? {
    guard let width, let height, width > 0, height > 0 else { return nil }
    return PadSize(width: width, height: height)
  }
}
