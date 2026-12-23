package com.signpad

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

class ExportOptions(json: String) {
  private val o = JSONObject(json)
  val jpeg = o.getBoolean("jpeg")
  val quality = o.getDouble("quality")
  val scale = o.getDouble("scale")
  val trim = o.getBoolean("trim")
  val file = o.getBoolean("file")
  val background = o.getBoolean("background")
  val clearAfter = o.getBoolean("clearAfter")
}

/** What was on the pad when the export was asked for. */
class ExportSource(
  val state: InkState,
  val background: PadImage?,
  val padColor: Int,
  val size: PadSize,
  val fit: Fit,
  val density: Double,
)

object Exporter {
  private const val MAX_SIDE = 4096.0

  /** An empty string when there is nothing to see. Call off the main thread. */
  fun export(context: Context, source: ExportSource, options: ExportOptions): String {
    val size = source.size
    if (size.isEmpty) error("The signature pad has no size yet")
    if (source.state.isEmpty) return ""

    val wanted = if (options.scale > 0) options.scale else source.density
    val scale = min(wanted, MAX_SIDE / max(size.width, size.height))
    val width = max((size.width * scale).roundToInt(), 1)
    val height = max((size.height * scale).roundToInt(), 1)
    val renderer = InkRenderer()

    val ink = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    renderer.drawState(Canvas(ink), source.state, size, source.fit, scale)
    val drawn = inkBounds(ink) ?: return ""
    val crop = if (options.trim) drawn else Rect(0, 0, width, height)

    val out = Bitmap.createBitmap(crop.width(), crop.height(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    // JPEG has no transparency: without this, empty areas come out black.
    if (options.jpeg) canvas.drawColor(Color.WHITE)
    canvas.drawColor(source.padColor)
    canvas.translate(-crop.left.toFloat(), -crop.top.toFloat())
    if (options.background && source.background != null) {
      renderer.drawImage(canvas, source.background.bitmap, source.state.base, size, source.fit, scale)
    }
    canvas.drawBitmap(ink, 0f, 0f, null)
    ink.recycle()

    val format = if (options.jpeg) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG
    val quality = (options.quality * 100).roundToInt().coerceIn(0, 100)
    try {
      if (options.file) {
        val folder = File(context.cacheDir, "signpad").apply { mkdirs() }
        val file = File(folder, "${UUID.randomUUID()}.${if (options.jpeg) "jpg" else "png"}")
        val written = file.outputStream().use { out.compress(format, quality, it) }
        if (!written) error("Could not write the signature file")
        return Uri.fromFile(file).toString()
      }
      val bytes = ByteArrayOutputStream().also { out.compress(format, quality, it) }.toByteArray()
      val mime = if (options.jpeg) "image/jpeg" else "image/png"
      return "data:$mime;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
    } finally {
      out.recycle()
    }
  }

  private fun inkBounds(bitmap: Bitmap): Rect? {
    val row = IntArray(bitmap.width)
    var left = bitmap.width
    var right = -1
    var top = -1
    var bottom = -1
    for (y in 0 until bitmap.height) {
      bitmap.getPixels(row, 0, row.size, 0, y, row.size, 1)
      val first = row.indexOfFirst { Color.alpha(it) != 0 }
      if (first < 0) continue
      if (top < 0) top = y
      bottom = y
      left = min(left, first)
      right = max(right, row.indexOfLast { Color.alpha(it) != 0 })
    }
    return if (right < 0) null else Rect(left, top, right + 1, bottom + 1)
  }
}
