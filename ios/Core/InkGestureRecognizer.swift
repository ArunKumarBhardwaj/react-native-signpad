import UIKit

/// Follows one finger or pencil.
///
/// It is a gesture recognizer, not `touchesBegan` on the view, because it recognizes on the first
/// contact. UIKit then rules out every other gesture for that touch: scroll views at any depth,
/// swipe-back, sheets and drawers. Nobody has to turn scrolling off.
final class InkGestureRecognizer: UIGestureRecognizer {
  var onBegin: ((UITouch) -> Void)?
  var onMove: (([UITouch]) -> Void)?
  /// The touch is nil when the system took it away.
  var onFinish: ((UITouch?) -> Void)?

  private var tracked: UITouch?

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard tracked == nil, let touch = touches.first else {
      touches.forEach { ignore($0, for: event) }
      return
    }
    touches.filter { $0 !== touch }.forEach { ignore($0, for: event) }
    tracked = touch
    state = .began
    cancelReactTouches()
    onBegin?(touch)
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let tracked, touches.contains(tracked) else { return }
    state = .changed
    onMove?(event.coalescedTouches(for: tracked) ?? [tracked])
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let touch = tracked, touches.contains(touch) else { return }
    tracked = nil
    onFinish?(touch)
    state = .ended
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let touch = tracked, touches.contains(touch) else { return }
    tracked = nil
    onFinish?(nil)
    state = .cancelled
  }

  override func reset() {
    super.reset()
    if tracked != nil {
      tracked = nil
      onFinish?(nil)
    }
  }

  override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }

  /// React Native keeps sending touches to JS otherwise, so a Pressable or PanResponder around the
  /// pad would react to the signature.
  private func cancelReactTouches() {
    var ancestor = view?.superview
    while let current = ancestor {
      for recognizer in current.gestureRecognizers ?? []
      where String(describing: type(of: recognizer)).hasSuffix("SurfaceTouchHandler") && recognizer.isEnabled {
        recognizer.isEnabled = false
        recognizer.isEnabled = true
      }
      ancestor = current.superview
    }
  }
}
