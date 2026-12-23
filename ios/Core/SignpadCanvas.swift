import UIKit

@objc(SignpadCanvasDelegate)
public protocol SignpadCanvasDelegate: AnyObject {
  func padReady()
  func padBegan()
  func padEnded()
  func padChanged(isEmpty: Bool, canUndo: Bool, canRedo: Bool, strokeCount: Int)
  func padResult(requestId: Int, value: String, error: String)
  func padFailed(message: String)
}

/// The pad itself. SignpadView.mm connects it to React Native.
@objc(SignpadCanvas)
public final class SignpadCanvas: UIView {
  /// A stroke being drawn. `last` is where the finger is, which may be too close to count as a point.
  private struct Live {
    var stroke: Stroke
    var builder: CurveBuilder
    var last: InkPoint
    var lastCurve: Curve?
  }

  @objc public weak var delegate: SignpadCanvasDelegate?

  @objc public var penColor = "black"
  @objc public var penArgb = Int32(bitPattern: 0xFF00_0000)
  @objc public var minWidth = 0.5
  @objc public var maxWidth = 2.5
  @objc public var dotSize = 0.0
  @objc public var minDistance = 2.0
  @objc public var usePressure = true
  @objc public var erasing = false

  @objc public var padArgb: Int32 = 0 {
    didSet { layer.backgroundColor = .argb(padArgb) }
  }

  @objc public var keepSize = false {
    didSet { if keepSize != oldValue { redraw() } }
  }

  @objc public var locked = false {
    didSet { recognizer.isEnabled = !locked }
  }

  @objc public var stylusOnly = false {
    didSet {
      let types: [UITouch.TouchType] = stylusOnly ? [.pencil] : [.direct, .pencil, .indirectPointer]
      recognizer.allowedTouchTypes = types.map { NSNumber(value: $0.rawValue) }
    }
  }

  private let recognizer = InkGestureRecognizer()
  private let backgroundLayer = CALayer()
  /// Finished ink, plus the current stroke when it is solid.
  private let inkLayer = CALayer()
  /// The current stroke when it is see-through: it is blended once, as a whole.
  private let washLayer = CALayer()
  private let tipLayer = CAShapeLayer()

  private var ink: CGContext?
  private var wash: CGContext?
  private var history = InkHistory()
  private var background: PadImage?
  private var live: Live?
  private var ready = false
  private var drawnSize = CGSize.zero
  private var imageRequest = 0
  private var backgroundRequest = 0

  private var density: Double { Double(max(traitCollection.displayScale, 1)) }
  private var size: PadSize { PadSize(width: bounds.width, height: bounds.height) }
  private var fit: Fit {
    guard let base = history.state.base, !keepSize else { return .identity }
    return Fit.inside(base, size)
  }

  override public init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    tipLayer.fillColor = nil
    tipLayer.lineCap = .round
    [backgroundLayer, inkLayer, washLayer, tipLayer].forEach(layer.addSublayer)

    recognizer.cancelsTouchesInView = false
    recognizer.onBegin = { [weak self] in self?.begin($0) }
    recognizer.onMove = { [weak self] in self?.move($0) }
    recognizer.onFinish = { [weak self] in self?.end($0) }
    addGestureRecognizer(recognizer)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  // MARK: Commands

  @objc public func clear() {
    finishStroke()
    imageRequest += 1
    if !history.state.strokes.isEmpty || history.state.image != nil { history.push(InkState()) }
    refresh()
  }

  @objc public func undo() {
    finishStroke()
    if history.undo() { refresh() }
  }

  @objc public func redo() {
    finishStroke()
    if history.redo() { refresh() }
  }

  @objc public func changePenColor(_ color: String, argb: Int32, recolor: Bool) {
    penColor = color
    penArgb = argb
    guard recolor, !history.state.strokes.isEmpty else { return }
    var next = history.state
    for i in next.strokes.indices {
      next.strokes[i].color = color
      next.strokes[i].argb = argb
    }
    history.push(next)
    refresh()
  }

  /// From the `dataURL` prop: never replaces something the user has drawn.
  @objc public func offerImage(_ uri: String) {
    if !uri.isEmpty, history.state.strokes.isEmpty, live == nil { loadImage(uri) }
  }

  @objc public func setImage(_ uri: String) {
    finishStroke()
    history = InkHistory()
    refresh()
    loadImage(uri)
  }

  @objc public func setBackgroundImage(_ uri: String) {
    backgroundRequest += 1
    let request = backgroundRequest
    background = nil
    showBackground()
    if uri.isEmpty { return }
    load(uri, isCurrent: { $0.backgroundRequest == request }) {
      $0.background = $1
      $0.showBackground()
    }
  }

  @objc public func loadStrokes(_ json: String, append: Bool) {
    finishStroke()
    let drawing: Drawing
    do {
      drawing = try JSONDecoder().decode(Drawing.self, from: Data(json.utf8))
    } catch {
      delegate?.padFailed(message: "Could not read the signature data: \(error.localizedDescription)")
      return
    }
    if append {
      captureBase()
      let toBase = fit.inverted
      var next = history.state
      next.strokes += drawing.strokes.map { $0.mapped(toBase) }
      history.push(next)
    } else {
      imageRequest += 1
      history.push(InkState(strokes: drawing.strokes, base: drawing.size))
      captureBase()
    }
    refresh()
  }

  @objc public func sendStrokes(_ requestId: Int) {
    let current = fit
    let strokes = (history.state.strokes + [live?.stroke].compactMap { $0 }).map { stroke -> Stroke in
      var copy = stroke.mapped(current)
      copy.argb = nil
      return copy
    }
    let drawing = Drawing(
      width: size.width, height: size.height, image: history.state.image?.uri ?? "", strokes: strokes)
    do {
      let json = String(decoding: try JSONEncoder().encode(drawing), as: UTF8.self)
      delegate?.padResult(requestId: requestId, value: json, error: "")
    } catch {
      delegate?.padResult(requestId: requestId, value: "", error: error.localizedDescription)
    }
  }

  @objc public func export(_ requestId: Int, options json: String) {
    finishStroke()
    guard let options = try? JSONDecoder().decode(ExportOptions.self, from: Data(json.utf8)) else {
      delegate?.padResult(requestId: requestId, value: "", error: "Bad export options")
      return
    }
    let source = ExportSource(
      state: history.state, background: background, padColor: .argb(padArgb), size: size, fit: fit, density: density)
    inBackground({ try Exporter.export(source, options) }) { pad, result in
      switch result {
      case .success(let value):
        if options.clearAfter, !value.isEmpty { pad.clear() }
        pad.delegate?.padResult(requestId: requestId, value: value, error: "")
      case .failure(let error):
        pad.delegate?.padResult(requestId: requestId, value: "", error: error.localizedDescription)
      }
    }
  }

  // MARK: Touch

  private func begin(_ touch: UITouch) {
    finishStroke()
    guard !size.isEmpty else { return }
    captureBase()
    let scale = fit.scale
    let point = point(from: touch)
    let stroke = Stroke(
      color: penColor,
      argb: penArgb,
      dotSize: (dotSize > 0 ? dotSize : (minWidth + maxWidth) / 2) / scale,
      minWidth: minWidth / scale,
      maxWidth: maxWidth / scale,
      compositeOperation: erasing ? Stroke.erase : Stroke.draw,
      points: [point]
    )
    var builder = CurveBuilder(minWidth: stroke.minWidth, maxWidth: stroke.maxWidth, dotSize: stroke.dotSize)
    _ = builder.add(point)
    live = Live(stroke: stroke, builder: builder, last: point)
    if let context = liveContext() {
      InkRenderer.drawDot(stroke, in: context, fit: fit, density: density)
    }
    show()
    delegate?.padBegan()
  }

  private func move(_ touches: [UITouch]) {
    for touch in touches {
      let point = point(from: touch)
      guard let previous = live?.stroke.points.last else { return }
      live?.last = point
      if previous.distance(to: point) > minDistance / fit.scale { addPoint(point) }
    }
    show()
  }

  private func end(_ touch: UITouch?) {
    if let touch { live?.last = point(from: touch) }
    finishStroke()
  }

  private func addPoint(_ point: InkPoint) {
    live?.stroke.points.append(point)
    draw(live?.builder.add(point))
  }

  private func draw(_ curve: Curve?) {
    guard let curve, let stroke = live?.stroke, let context = liveContext() else { return }
    live?.lastCurve = curve
    InkRenderer.draw([curve], of: stroke, in: context, fit: fit, density: density)
  }

  private func finishStroke() {
    guard let current = live, let previous = current.stroke.points.last else { return }
    // Keep the exact end of a line, but let a slightly shaky tap stay a dot.
    let slack = current.stroke.points.count == 1 ? 1.0 : 0.0
    if previous.distance(to: current.last) > slack { addPoint(current.last) }
    draw(live?.builder.finish())
    guard let stroke = live?.stroke else { return }
    live = nil

    if let image = wash?.makeImage(), let ink {
      ink.saveGState()
      ink.setAlpha(stroke.alpha)
      ink.translateBy(x: 0, y: CGFloat(ink.height))
      ink.scaleBy(x: 1, y: -1)
      ink.draw(image, in: CGRect(x: 0, y: 0, width: ink.width, height: ink.height))
      ink.restoreGState()
    }
    wash = nil
    var next = history.state
    next.strokes.append(stroke)
    history.push(next)
    show()
    notifyChange()
    delegate?.padEnded()
  }

  private func point(from touch: UITouch) -> InkPoint {
    let location = touch.preciseLocation(in: self)
    let current = fit
    var pressure: Double?
    if usePressure, touch.type == .pencil, touch.maximumPossibleForce > 0, touch.force > 0 {
      pressure = touch.force / touch.maximumPossibleForce
    }
    return InkPoint(
      x: (location.x - current.dx) / current.scale,
      y: (location.y - current.dy) / current.scale,
      time: touch.timestamp * 1000,
      pressure: pressure
    )
  }

  // MARK: Images

  private func loadImage(_ uri: String) {
    imageRequest += 1
    let request = imageRequest
    if uri.isEmpty { return }
    load(uri, isCurrent: { $0.imageRequest == request }) {
      $0.history.state.image = $1
      $0.captureBase()
      $0.refresh()
    }
  }

  private func load(
    _ uri: String, isCurrent: @escaping (SignpadCanvas) -> Bool, done: @escaping (SignpadCanvas, PadImage) -> Void
  ) {
    inBackground({ PadImage(uri: uri, image: try ImageLoader.load(uri)) }) { pad, result in
      guard isCurrent(pad) else { return }
      switch result {
      case .success(let image): done(pad, image)
      case .failure(let error):
        pad.delegate?.padFailed(message: "Could not load the image: \(error.localizedDescription)")
      }
    }
  }

  private func inBackground<T>(
    _ work: @escaping () throws -> T, done: @escaping (SignpadCanvas, Result<T, Error>) -> Void
  ) {
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let result = Result(catching: work)
      DispatchQueue.main.async {
        if let self { done(self, result) }
      }
    }
  }

  // MARK: Drawing

  override public func layoutSubviews() {
    super.layoutSubviews()
    guard !size.isEmpty, bounds.size != drawnSize else { return }
    if !history.state.strokes.isEmpty || history.state.image != nil { captureBase() }
    redraw()
    if !ready {
      ready = true
      delegate?.padReady()
    }
  }

  override public func traitCollectionDidChange(_ previous: UITraitCollection?) {
    super.traitCollectionDidChange(previous)
    if ready, previous?.displayScale != traitCollection.displayScale { redraw() }
  }

  private func liveContext() -> CGContext? {
    guard let live else { return nil }
    if live.stroke.isSolid { return ink }
    if wash == nil { wash = newLayer() }
    return wash
  }

  private func newLayer() -> CGContext? {
    InkRenderer.makeContext(
      width: Int((size.width * density).rounded()), height: Int((size.height * density).rounded()))
  }

  private func redraw() {
    drawnSize = bounds.size
    wash = nil
    ink = newLayer()
    if let ink { InkRenderer.draw(history.state, in: ink, size: size, fit: fit, density: density) }
    if let stroke = live?.stroke, let context = liveContext() {
      InkRenderer.drawSolid(stroke, in: context, fit: fit, density: density)
    }
    show()
    showBackground()
  }

  private func show() {
    withoutAnimation {
      for (target, context) in [(inkLayer, ink), (washLayer, wash)] {
        target.frame = bounds
        target.contents = context?.makeImage()
      }
      washLayer.opacity = Float(live?.stroke.alpha ?? 1)
      tipLayer.path = tip()
    }
  }

  /// The bit between the last finished curve and the finger.
  private func tip() -> CGPath? {
    guard let live, live.stroke.isSolid, !live.stroke.erases, let start = live.stroke.points.first,
      live.last != start
    else { return nil }
    let current = fit
    func onScreen(_ x: Double, _ y: Double) -> CGPoint {
      CGPoint(x: x * current.scale + current.dx, y: y * current.scale + current.dy)
    }
    let path = CGMutablePath()
    path.move(to: onScreen(live.lastCurve?.x3 ?? start.x, live.lastCurve?.y3 ?? start.y))
    path.addLine(to: onScreen(live.last.x, live.last.y))
    tipLayer.strokeColor = live.stroke.solidColor
    tipLayer.lineWidth = (live.lastCurve?.endRadius ?? live.stroke.minWidth) * 2 * current.scale
    return path
  }

  private func showBackground() {
    withoutAnimation {
      backgroundLayer.contents = background?.image
      if let image = background?.image {
        backgroundLayer.frame = InkRenderer.frame(of: image, base: history.state.base, size: size, fit: fit)
      }
    }
  }

  private func withoutAnimation(_ change: () -> Void) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    change()
    CATransaction.commit()
  }

  private func captureBase() {
    if history.state.base == nil, !size.isEmpty { history.state.base = size }
  }

  private func refresh() {
    redraw()
    notifyChange()
  }

  private func notifyChange() {
    delegate?.padChanged(
      isEmpty: history.state.isEmpty, canUndo: history.canUndo, canRedo: history.canRedo,
      strokeCount: history.state.strokes.count)
  }
}
