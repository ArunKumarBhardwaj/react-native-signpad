package com.signpad

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF

/** Puts strokes and images on a canvas. Used for the screen and, on other threads, for exports. */
class InkRenderer {
  private val ink =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
    }
  private val picture = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

  fun drawState(canvas: Canvas, state: InkState, size: PadSize, fit: Fit, density: Double) {
    state.image?.let { drawImage(canvas, it.bitmap, state.base, size, fit, density) }
    for (stroke in state.strokes) {
      if (stroke.isSolid) {
        drawSolid(canvas, stroke, fit, density)
      } else {
        // One layer per stroke, so see-through ink has no dark joints.
        canvas.saveLayerAlpha(null, Color.alpha(stroke.argb))
        drawSolid(canvas, stroke, fit, density)
        canvas.restore()
      }
    }
  }

  /** The whole stroke, ignoring its transparency. */
  fun drawSolid(canvas: Canvas, stroke: Stroke, fit: Fit, density: Double) {
    if (stroke.points.size == 1) drawDot(canvas, stroke, fit, density)
    else drawCurves(canvas, stroke, curvesOf(stroke), fit, density)
  }

  fun drawDot(canvas: Canvas, stroke: Stroke, fit: Fit, density: Double) =
    canvas.inPadSpace(fit, density) {
      prepare(stroke)
      val p = stroke.points[0]
      ink.strokeWidth = (stroke.dotSize * 2).toFloat()
      canvas.drawPoint(p.x.toFloat(), p.y.toFloat(), ink)
    }

  fun drawCurves(canvas: Canvas, stroke: Stroke, curves: List<Curve>, fit: Fit, density: Double) =
    canvas.inPadSpace(fit, density) {
      prepare(stroke)
      for (curve in curves) {
        var px = curve.x0.toFloat()
        var py = curve.y0.toFloat()
        curve.forEachDab { x, y, radius ->
          ink.strokeWidth = (radius * 2).toFloat()
          canvas.drawLine(px, py, x.toFloat(), y.toFloat(), ink)
          px = x.toFloat()
          py = y.toFloat()
        }
      }
    }

  /** The bit between the last finished curve and the finger. */
  fun drawTip(canvas: Canvas, stroke: Stroke, tip: Curve, fit: Fit, density: Double) =
    canvas.inPadSpace(fit, density) {
      prepare(stroke)
      ink.strokeWidth = (tip.endRadius * 2).toFloat()
      canvas.drawLine(tip.x0.toFloat(), tip.y0.toFloat(), tip.x3.toFloat(), tip.y3.toFloat(), ink)
    }

  fun drawImage(canvas: Canvas, image: Bitmap, base: PadSize?, size: PadSize, fit: Fit, density: Double) {
    val outer = if (base == null) Fit.IDENTITY else fit
    val natural = PadSize(image.width.toDouble(), image.height.toDouble())
    val inner = Fit.inside(natural, if (outer == Fit.IDENTITY) size else base!!)
    canvas.inPadSpace(outer, density) {
      val target =
        RectF(
          inner.dx.toFloat(),
          inner.dy.toFloat(),
          (inner.dx + natural.width * inner.scale).toFloat(),
          (inner.dy + natural.height * inner.scale).toFloat(),
        )
      canvas.drawBitmap(image, null, target, picture)
    }
  }

  private fun prepare(stroke: Stroke) {
    ink.color = stroke.argb or OPAQUE
    ink.xfermode = if (stroke.erases) ERASE else null
  }

  private inline fun Canvas.inPadSpace(fit: Fit, density: Double, draw: () -> Unit) {
    val saved = save()
    scale(density.toFloat(), density.toFloat())
    translate(fit.dx.toFloat(), fit.dy.toFloat())
    scale(fit.scale.toFloat(), fit.scale.toFloat())
    draw()
    restoreToCount(saved)
  }

  private companion object {
    const val OPAQUE = 0xFF shl 24
    val ERASE = PorterDuffXfermode(PorterDuff.Mode.DST_OUT)
  }
}

val Stroke.isSolid get() = erases || Color.alpha(argb) == 255
