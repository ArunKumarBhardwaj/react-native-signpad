package com.signpad

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class InkEngineTest {
  @Test
  fun curvesMatchTheSharedFixtures() {
    val file = File(System.getProperty("signpad.fixtures")!!)
    val cases = JSONArray(file.readText())
    for (i in 0 until cases.length()) {
      val case = cases.getJSONObject(i)
      val name = case.getString("name")
      val stroke = case.getJSONObject("stroke").put("argb", 0)
      val drawing = StrokeJson.parse(JSONObject().put("strokes", JSONArray().put(stroke)).toString())
      val expected = case.getJSONArray("curves")
      val actual = curvesOf(drawing.strokes[0])
      assertEquals(name, expected.length(), actual.size)
      actual.forEachIndexed { j, c ->
        val e = expected.getJSONObject(j)
        val values = listOf(c.x0, c.y0, c.x1, c.y1, c.x2, c.y2, c.x3, c.y3, c.startRadius, c.endRadius)
        KEYS.zip(values).forEach { (key, value) -> assertEquals("$name.$key", e.getDouble(key), value, 1e-9) }
      }
    }
  }

  private companion object {
    val KEYS = listOf("x0", "y0", "x1", "y1", "x2", "y2", "x3", "y3", "startRadius", "endRadius")
  }
}
