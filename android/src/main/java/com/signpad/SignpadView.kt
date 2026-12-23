package com.signpad

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import com.facebook.react.uimanager.events.NativeGestureUtil
import java.util.concurrent.Executors

class SignpadView(context: Context) : View(context) {
  interface Listener {
    fun onReady()

    fun onBegin()

    fun onEnd()

    fun onChange(state: InkState, canUndo: Boolean, canRedo: Boolean)

    fun onResult(requestId: Int, value: String, error: String)

    fun onError(message: String)
  }

  /** A stroke being drawn. `last` is where the finger is, which may be too close to count as a point. */
  private class Live(val pointerId: Int, val stroke: Stroke, val points: MutableList<InkPoint>) {
    val builder = CurveBuilder(stroke.minWidth, stroke.maxWidth, stroke.dotSize)
    var last = points[0]
    var lastCurve: Curve? = null

    init {
      builder.add(last)
    }
  }

  var listener: Listener? = null

  var penColor = "black"
  var penArgb = Color.BLACK
  var minWidth = 0.5
  var maxWidth = 2.5
  var dotSize = 0.0
  var minDistance = 2.0
  var stylusOnly = false
  var usePressure = true

  var padArgb = Color.TRANSPARENT
    set(value) {
      field = value
      invalidate()
    }

  var keepSize = false
    set(value) {
      if (field == value) return
      field = value
      redraw()
    }

  var locked = false
    set(value) {
      if (field == value) return
      field = value
      if (value) finishStroke()
      protectEdges()
    }

  private val density = resources.displayMetrics.density.toDouble()
  private val history = InkHistory()
  private val renderer = InkRenderer()
  private var background: PadImage? = null
  private var erasing = false
  private var ready = false
  private var live: Live? = null
  private var imageRequest = 0
  private var backgroundRequest = 0

  /** Finished ink, plus the current stroke when it is solid. */
  private var ink: Bitmap? = null
  /** The current stroke when it is see-through: it is blended once, as a whole. */
  private var wash: Bitmap? = null

  private val size
    get() = PadSize(width / density, height / density)

  private val fit: Fit
    get() {
      val base = history.state.base
      return if (base == null || keepSize) Fit.IDENTITY else Fit.inside(base, size)
    }

  // Commands

  fun clear() {
    finishStroke()
    imageRequest++
    if (history.state.strokes.isNotEmpty() || history.state.image != null) history.push(InkState())
    refresh()
  }

  fun undo() {
    finishStroke()
    if (history.undo()) refresh()
  }

  fun redo() {
    finishStroke()
    if (history.redo()) refresh()
  }

  fun setErasing(value: Boolean) {
    erasing = value
  }

  fun changePenColor(color: String, argb: Int, recolor: Boolean) {
    penColor = color
    penArgb = argb
    val state = history.state
    if (!recolor || state.strokes.isEmpty()) return
    history.push(state.copy(strokes = state.strokes.map { it.copy(color = color, argb = argb) }))
    refresh()
  }

  /** From the `dataURL` prop: never replaces something the user has drawn. */
  fun offerImage(uri: String) {
    if (uri.isNotEmpty() && history.state.strokes.isEmpty() && live == null) loadImage(uri)
  }

  fun setImage(uri: String) {
    finishStroke()
    history.reset()
    refresh()
    loadImage(uri)
  }

  fun setBackgroundImage(uri: String) {
    val request = ++backgroundRequest
    background = null
    invalidate()
    if (uri.isEmpty()) return
    load(uri, { request == backgroundRequest }) {
      background = it
      invalidate()
    }
  }

  fun loadStrokes(json: String, append: Boolean) {
    finishStroke()
    val drawing =
      try {
        StrokeJson.parse(json)
      } catch (e: Exception) {
        listener?.onError("Could not read the signature data: ${e.message}")
        return
      }
    if (append) {
      captureBase()
      val state = history.state
      history.push(state.copy(strokes = state.strokes + drawing.strokes.map { it.mapped(fit.inverted()) }))
    } else {
      imageRequest++
      history.push(InkState(drawing.strokes, base = drawing.size))
      captureBase()
    }
    refresh()
  }

  fun sendStrokes(requestId: Int) {
    val current = fit
    val strokes = (history.state.strokes + listOfNotNull(live?.let(::recorded))).map { it.mapped(current) }
    listener?.onResult(requestId, StrokeJson.write(size, history.state.image?.uri ?: "", strokes), "")
  }

  fun export(requestId: Int, optionsJson: String) {
    finishStroke()
    val options = ExportOptions(optionsJson)
    val source = ExportSource(history.state, background, padArgb, size, fit, density)
    val app = context.applicationContext
    inBackground({ Exporter.export(app, source, options) }) { result ->
      result.onSuccess {
        if (options.clearAfter && it.isNotEmpty()) clear()
        listener?.onResult(requestId, it, "")
      }
      result.onFailure { listener?.onResult(requestId, "", it.message ?: it.toString()) }
    }
  }

  // Touch

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    val current = live
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        if (locked || width == 0 || height == 0 || (stylusOnly && !event.isStylus(0))) return false
        begin(event)
      }
      MotionEvent.ACTION_MOVE -> {
        val index = current?.let { event.findPointerIndex(it.pointerId) } ?: -1
        if (index < 0) return true
        // Android groups several samples into one event. Skipping them makes fast lines angular.
        for (h in 0 until event.historySize) extend(event.point(index, h))
        extend(event.point(index))
        invalidate()
      }
      MotionEvent.ACTION_POINTER_UP,
      MotionEvent.ACTION_UP -> {
        if (current == null || event.getPointerId(event.actionIndex) != current.pointerId) return true
        current.last = event.point(event.actionIndex)
        finishStroke()
        NativeGestureUtil.notifyNativeGestureEnded(this, event)
      }
      // The system took the touch away. Keep what the user has already drawn.
      MotionEvent.ACTION_CANCEL -> finishStroke()
    }
    return true
  }

  private fun begin(event: MotionEvent) {
    finishStroke()
    // Native parents (scroll views, pagers, sheets, drawers) must leave this touch alone...
    parent?.requestDisallowInterceptTouchEvent(true)
    // ...and so must JS ones (Pressable, PanResponder).
    NativeGestureUtil.notifyNativeGestureStarted(this, event)

    captureBase()
    val scale = fit.scale
    val points = mutableListOf(event.point(0))
    val stroke =
      Stroke(
        color = penColor,
        argb = penArgb,
        dotSize = (if (dotSize > 0) dotSize else (minWidth + maxWidth) / 2) / scale,
        minWidth = minWidth / scale,
        maxWidth = maxWidth / scale,
        erases = erasing || event.getToolType(0) == MotionEvent.TOOL_TYPE_ERASER,
        points = points,
      )
    live = Live(event.getPointerId(0), stroke, points)
    drawLive { renderer.drawDot(it, stroke, fit, density) }
    invalidate()
    listener?.onBegin()
  }

  private fun extend(point: InkPoint) {
    val live = live ?: return
    live.last = point
    if (live.points.last().distanceTo(point) > minDistance / fit.scale) addPoint(live, point)
  }

  private fun addPoint(live: Live, point: InkPoint) {
    live.points.add(point)
    draw(live, live.builder.add(point))
  }

  private fun draw(live: Live, curve: Curve?) {
    if (curve == null) return
    live.lastCurve = curve
    drawLive { renderer.drawCurves(it, live.stroke, listOf(curve), fit, density) }
  }

  private fun finishStroke() {
    val live = live ?: return
    val gap = live.points.last().distanceTo(live.last)
    // Keep the exact end of a line, but let a slightly shaky tap stay a dot.
    if (gap > (if (live.points.size == 1) 1.0 else 0.0)) addPoint(live, live.last)
    draw(live, live.builder.finish())
    this.live = null

    val stroke = recorded(live)
    wash?.let { layer ->
      ink?.let { target -> Canvas(target).drawBitmap(layer, 0f, 0f, washPaint(stroke)) }
      layer.recycle()
      wash = null
    }
    val state = history.state
    history.push(state.copy(strokes = state.strokes + stroke))
    invalidate()
    notifyChange()
    listener?.onEnd()
  }

  private fun recorded(live: Live) = live.stroke.copy(points = live.points.toList())

  private fun MotionEvent.isStylus(index: Int) =
    getToolType(index).let { it == MotionEvent.TOOL_TYPE_STYLUS || it == MotionEvent.TOOL_TYPE_ERASER }

  private fun MotionEvent.point(index: Int, h: Int = -1): InkPoint {
    val rawX = if (h < 0) getX(index) else getHistoricalX(index, h)
    val rawY = if (h < 0) getY(index) else getHistoricalY(index, h)
    val time = if (h < 0) eventTime else getHistoricalEventTime(h)
    val force = if (h < 0) getPressure(index) else getHistoricalPressure(index, h)
    val current = fit
    return InkPoint(
      x = (rawX / density - current.dx) / current.scale,
      y = (rawY / density - current.dy) / current.scale,
      time = time.toDouble(),
      pressure = if (usePressure && isStylus(index) && force > 0) force.toDouble() else null,
    )
  }

  // Images

  private fun loadImage(uri: String) {
    val request = ++imageRequest
    if (uri.isEmpty()) return
    load(uri, { request == imageRequest }) {
      history.amend(history.state.copy(image = it))
      captureBase()
      refresh()
    }
  }

  private fun load(uri: String, isCurrent: () -> Boolean, done: (PadImage) -> Unit) {
    val app = context.applicationContext
    inBackground({ PadImage(uri, ImageLoader.load(app, uri)) }) { result ->
      if (!isCurrent()) return@inBackground
      result.onSuccess(done)
      result.onFailure { listener?.onError("Could not load the image: ${it.message ?: it}") }
    }
  }

  /** `runCatching` also catches running out of memory, which must not take the app down. */
  private fun <T> inBackground(work: () -> T, done: (Result<T>) -> Unit) {
    WORKERS.execute {
      val result = runCatching(work)
      MAIN.post { done(result) }
    }
  }

  // Drawing

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w == 0 || h == 0) return
    if (history.state.strokes.isNotEmpty() || history.state.image != null) captureBase()
    redraw()
    protectEdges()
    if (!ready) {
      ready = true
      listener?.onReady()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (ink == null) redraw()
  }

  override fun onDetachedFromWindow() {
    finishStroke()
    // The strokes stay; the pixels are drawn again if the view comes back.
    ink?.recycle()
    ink = null
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    canvas.drawColor(padArgb)
    background?.let { renderer.drawImage(canvas, it.bitmap, history.state.base, size, fit, density) }
    ink?.let { canvas.drawBitmap(it, 0f, 0f, null) }

    val live = live ?: return
    val tip = tipOf(live)
    wash?.let {
      canvas.saveLayerAlpha(null, Color.alpha(live.stroke.argb))
      canvas.drawBitmap(it, 0f, 0f, null)
      if (tip != null) renderer.drawTip(canvas, live.stroke, tip, fit, density)
      canvas.restore()
      return
    }
    if (tip != null && !live.stroke.erases) renderer.drawTip(canvas, live.stroke, tip, fit, density)
  }

  private fun tipOf(live: Live): Curve? {
    val start = live.points[0]
    val x = live.lastCurve?.x3 ?: start.x
    val y = live.lastCurve?.y3 ?: start.y
    val end = live.last
    if (end === start) return null
    val radius = live.lastCurve?.endRadius ?: live.stroke.minWidth
    return Curve(x, y, x, y, end.x, end.y, end.x, end.y, radius, radius)
  }

  private inline fun drawLive(draw: (Canvas) -> Unit) {
    val live = live ?: return
    val target = if (live.stroke.isSolid) ink else wash ?: newLayer().also { wash = it }
    if (target != null) draw(Canvas(target))
  }

  private fun redraw() {
    invalidate()
    ink?.recycle()
    wash?.recycle()
    wash = null
    ink = newLayer()
    val target = ink ?: return
    renderer.drawState(Canvas(target), history.state, size, fit, density)
    live?.let { current ->
      drawLive { canvas -> renderer.drawSolid(canvas, recorded(current), fit, density) }
    }
  }

  private fun newLayer(): Bitmap? {
    if (width == 0 || height == 0) return null
    return try {
      Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    } catch (e: OutOfMemoryError) {
      listener?.onError("Not enough memory for a ${width}x$height signature pad")
      null
    }
  }

  private fun washPaint(stroke: Stroke) = Paint().apply { alpha = Color.alpha(stroke.argb) }

  private fun captureBase() {
    if (history.state.base == null && !size.isEmpty) history.amend(history.state.copy(base = size))
  }

  private fun refresh() {
    redraw()
    notifyChange()
  }

  private fun notifyChange() {
    listener?.onChange(history.state, history.canUndo, history.canRedo)
  }

  /** Lets a stroke start at the screen edge instead of triggering the back gesture. */
  private fun protectEdges() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    systemGestureExclusionRects = if (locked) emptyList() else listOf(Rect(0, 0, width, height))
  }

  private companion object {
    val WORKERS = Executors.newCachedThreadPool()
    val MAIN = Handler(Looper.getMainLooper())
  }
}
