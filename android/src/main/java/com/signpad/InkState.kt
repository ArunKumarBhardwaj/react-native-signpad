package com.signpad

import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject

class PadImage(val uri: String, val bitmap: Bitmap)

/** Everything on the pad. Never changed in place, so undo and background export can hold on to it. */
data class InkState(
  val strokes: List<Stroke> = emptyList(),
  val image: PadImage? = null,
  /** The pad size the strokes were drawn at. Null until something is drawn. */
  val base: PadSize? = null,
) {
  val isEmpty get() = image == null && strokes.all { it.erases }
}

/** Undo and redo. Clear is a step like any other, so it can be undone too. */
class InkHistory {
  var state = InkState()
    private set
  private val past = ArrayDeque<InkState>()
  private val future = ArrayDeque<InkState>()

  val canUndo get() = past.isNotEmpty()
  val canRedo get() = future.isNotEmpty()

  fun push(next: InkState) {
    past.addLast(state)
    future.clear()
    state = next
  }

  /** Changes the current state without making an undo step. */
  fun amend(next: InkState) {
    state = next
  }

  fun reset() {
    past.clear()
    future.clear()
    state = InkState()
  }

  fun undo(): Boolean = move(past, future)

  fun redo(): Boolean = move(future, past)

  private fun move(from: ArrayDeque<InkState>, to: ArrayDeque<InkState>): Boolean {
    val next = from.removeLastOrNull() ?: return false
    to.addLast(state)
    state = next
    return true
  }
}

class Drawing(val size: PadSize?, val strokes: List<Stroke>)

object StrokeJson {
  fun parse(json: String): Drawing {
    val root = JSONObject(json)
    val size = PadSize(root.optDouble("width", 0.0), root.optDouble("height", 0.0))
    return Drawing(size.takeUnless { it.isEmpty }, root.getJSONArray("strokes").objects().map(::stroke))
  }

  fun write(size: PadSize, image: String, strokes: List<Stroke>): String =
    JSONObject()
      .put("width", size.width)
      .put("height", size.height)
      .put("image", image)
      .put("strokes", JSONArray(strokes.map(::json)))
      .toString()

  private fun stroke(o: JSONObject) =
    Stroke(
      color = o.getString("color"),
      argb = o.getInt("argb"),
      dotSize = o.getDouble("dotSize"),
      minWidth = o.getDouble("minWidth"),
      maxWidth = o.getDouble("maxWidth"),
      erases = o.optString("compositeOperation") == ERASE,
      points =
        o.getJSONArray("points").objects().map { p ->
          val pressure = p.optDouble("pressure").takeUnless { it.isNaN() }
          InkPoint(p.getDouble("x"), p.getDouble("y"), p.getDouble("time"), pressure)
        },
    )

  private fun json(s: Stroke) =
    JSONObject()
      .put("color", s.color)
      .put("dotSize", s.dotSize)
      .put("minWidth", s.minWidth)
      .put("maxWidth", s.maxWidth)
      .put("compositeOperation", if (s.erases) ERASE else "source-over")
      .put(
        "points",
        JSONArray(
          s.points.map { p ->
            JSONObject().put("x", p.x).put("y", p.y).put("time", p.time).also { o ->
              p.pressure?.let { o.put("pressure", it) }
            }
          }
        ),
      )

  private fun JSONArray.objects() = (0 until length()).map(::getJSONObject)

  private const val ERASE = "destination-out"
}
