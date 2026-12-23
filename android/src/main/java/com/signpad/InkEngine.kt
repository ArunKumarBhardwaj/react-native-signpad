package com.signpad

import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

// A port of src/engine.ts. fixtures/strokes.json holds the numbers both must produce.

data class InkPoint(val x: Double, val y: Double, val time: Double, val pressure: Double? = null) {
  fun distanceTo(other: InkPoint) = hypot(x - other.x, y - other.y)
}

data class Stroke(
  val color: String,
  val argb: Int,
  val dotSize: Double,
  val minWidth: Double,
  val maxWidth: Double,
  val erases: Boolean,
  val points: List<InkPoint>,
)

data class Curve(
  val x0: Double,
  val y0: Double,
  val x1: Double,
  val y1: Double,
  val x2: Double,
  val y2: Double,
  val x3: Double,
  val y3: Double,
  val startRadius: Double,
  val endRadius: Double,
)

class CurveBuilder(private val minWidth: Double, private val maxWidth: Double, dotSize: Double) {
  private val window = ArrayList<InkPoint>(5)
  private var velocity = 0.0
  private var radius = dotSize

  /** The curve this point completes, if any. It ends one point back. */
  fun add(point: InkPoint): Curve? {
    if (window.isEmpty()) window.add(point)
    window.add(point)
    if (window.size > 4) window.removeAt(0)
    return if (window.size == 4) curve() else null
  }

  /** The last piece of the stroke. Without it a line stops short of the finger. */
  fun finish(): Curve? = if (window.size >= 3) add(window[window.size - 1]) else null

  private fun curve(): Curve {
    val (p0, p1, p2, p3) = window
    val (cx1, cy1) = controlPoint(p0, p1, p2, first = true)
    val (cx2, cy2) = controlPoint(p1, p2, p3, first = false)
    val startRadius = radius
    radius = nextRadius(p1, p2)
    return Curve(p1.x, p1.y, cx1, cy1, cx2, cy2, p2.x, p2.y, startRadius, radius)
  }

  private fun nextRadius(from: InkPoint, to: InkPoint): Double {
    if (to.pressure != null) return minWidth + (maxWidth - minWidth) * to.pressure.coerceIn(0.0, 1.0)
    val elapsed = to.time - from.time
    val speed = if (elapsed > 0) from.distanceTo(to) / elapsed else 0.0
    velocity = VELOCITY_WEIGHT * speed + (1 - VELOCITY_WEIGHT) * velocity
    return max(maxWidth / (velocity + 1), minWidth)
  }

  private fun controlPoint(a: InkPoint, b: InkPoint, c: InkPoint, first: Boolean): Pair<Double, Double> {
    val l1 = a.distanceTo(b)
    val l2 = b.distanceTo(c)
    val k = if (l1 + l2 > 0) l2 / (l1 + l2) else 0.0
    val m1x = (a.x + b.x) / 2
    val m1y = (a.y + b.y) / 2
    val m2x = (b.x + c.x) / 2
    val m2y = (b.y + c.y) / 2
    val tx = b.x - (m2x + (m1x - m2x) * k)
    val ty = b.y - (m2y + (m1y - m2y) * k)
    return if (first) Pair(m2x + tx, m2y + ty) else Pair(m1x + tx, m1y + ty)
  }

  private companion object {
    const val VELOCITY_WEIGHT = 0.7
  }
}

fun curvesOf(stroke: Stroke): List<Curve> {
  val builder = CurveBuilder(stroke.minWidth, stroke.maxWidth, stroke.dotSize)
  val curves = stroke.points.mapNotNull(builder::add)
  return curves + listOfNotNull(builder.finish())
}

/** Visits positions along a curve, starting at its first point. */
inline fun Curve.forEachDab(visit: (x: Double, y: Double, radius: Double) -> Unit) {
  val length = hypot(x1 - x0, y1 - y0) + hypot(x2 - x1, y2 - y1) + hypot(x3 - x2, y3 - y2)
  val steps = ceil(length / 1.5).coerceIn(1.0, 400.0).toInt()
  for (i in 0..steps) {
    val t = i.toDouble() / steps
    val u = 1 - t
    val a = u * u * u
    val b = 3 * u * u * t
    val c = 3 * u * t * t
    val d = t * t * t
    visit(
      a * x0 + b * x1 + c * x2 + d * x3,
      a * y0 + b * y1 + c * y2 + d * y3,
      startRadius + (endRadius - startRadius) * t,
    )
  }
}

data class PadSize(val width: Double, val height: Double) {
  val isEmpty get() = width <= 0 || height <= 0
}

data class Fit(val scale: Double, val dx: Double, val dy: Double) {
  fun inverted() = Fit(1 / scale, -dx / scale, -dy / scale)

  companion object {
    val IDENTITY = Fit(1.0, 0.0, 0.0)

    /** Centres `content` inside `box` at the largest size that shows all of it. */
    fun inside(content: PadSize, box: PadSize): Fit {
      if (content.isEmpty || box.isEmpty) return IDENTITY
      val scale = min(box.width / content.width, box.height / content.height)
      return Fit(scale, (box.width - content.width * scale) / 2, (box.height - content.height * scale) / 2)
    }
  }
}

fun Stroke.mapped(fit: Fit): Stroke {
  if (fit == Fit.IDENTITY) return this
  return copy(
    dotSize = dotSize * fit.scale,
    minWidth = minWidth * fit.scale,
    maxWidth = maxWidth * fit.scale,
    points = points.map { it.copy(x = it.x * fit.scale + fit.dx, y = it.y * fit.scale + fit.dy) },
  )
}
