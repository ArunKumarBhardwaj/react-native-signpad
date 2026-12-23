package com.signpad

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.SignpadViewManagerDelegate
import com.facebook.react.viewmanagers.SignpadViewManagerInterface

@ReactModule(name = SignpadViewManager.NAME)
class SignpadViewManager : SimpleViewManager<SignpadView>(), SignpadViewManagerInterface<SignpadView> {
  private val delegate = SignpadViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<SignpadView> = delegate

  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) =
    SignpadView(context).also { it.listener = Emitter(it) }

  override fun onDropViewInstance(view: SignpadView) {
    view.listener = null
    super.onDropViewInstance(view)
  }

  // Props

  override fun setPenColor(view: SignpadView, value: String?) {
    view.penColor = value ?: "black"
  }

  override fun setPenArgb(view: SignpadView, value: Int) {
    view.penArgb = value
  }

  override fun setPadArgb(view: SignpadView, value: Int) {
    view.padArgb = value
  }

  override fun setPenMinWidth(view: SignpadView, value: Double) {
    view.minWidth = value
  }

  override fun setPenMaxWidth(view: SignpadView, value: Double) {
    view.maxWidth = value
  }

  override fun setPenDotSize(view: SignpadView, value: Double) {
    view.dotSize = value
  }

  override fun setPenMinDistance(view: SignpadView, value: Double) {
    view.minDistance = value
  }

  override fun setLocked(view: SignpadView, value: Boolean) {
    view.locked = value
  }

  override fun setStylusOnly(view: SignpadView, value: Boolean) {
    view.stylusOnly = value
  }

  override fun setUsePressure(view: SignpadView, value: Boolean) {
    view.usePressure = value
  }

  override fun setKeepSizeOnResize(view: SignpadView, value: Boolean) {
    view.keepSize = value
  }

  override fun setImageUri(view: SignpadView, value: String?) = view.offerImage(value.orEmpty())

  override fun setBackgroundUri(view: SignpadView, value: String?) = view.setBackgroundImage(value.orEmpty())

  // Commands

  override fun clear(view: SignpadView) = view.clear()

  override fun undo(view: SignpadView) = view.undo()

  override fun redo(view: SignpadView) = view.redo()

  override fun setErasing(view: SignpadView, erasing: Boolean) = view.setErasing(erasing)

  override fun setPenColor(view: SignpadView, color: String, argb: Int, recolor: Boolean) =
    view.changePenColor(color, argb, recolor)

  override fun setPenSize(view: SignpadView, min: Double, max: Double) {
    view.minWidth = min
    view.maxWidth = max
  }

  override fun setImage(view: SignpadView, uri: String) = view.setImage(uri)

  override fun loadStrokes(view: SignpadView, json: String, append: Boolean) = view.loadStrokes(json, append)

  override fun requestStrokes(view: SignpadView, requestId: Int) = view.sendStrokes(requestId)

  override fun exportImage(view: SignpadView, requestId: Int, optionsJson: String) =
    view.export(requestId, optionsJson)

  companion object {
    const val NAME = "SignpadView"
  }
}

private class Emitter(private val view: SignpadView) : SignpadView.Listener {
  override fun onReady() = send("topPadReady")

  override fun onBegin() = send("topPadBegin")

  override fun onEnd() = send("topPadEnd")

  override fun onChange(state: InkState, canUndo: Boolean, canRedo: Boolean) =
    send("topPadChange") {
      putBoolean("isEmpty", state.isEmpty)
      putBoolean("canUndo", canUndo)
      putBoolean("canRedo", canRedo)
      putInt("strokeCount", state.strokes.size)
    }

  override fun onResult(requestId: Int, value: String, error: String) =
    send("topPadResult") {
      putInt("requestId", requestId)
      putString("value", value)
      putString("error", error)
    }

  override fun onError(message: String) = send("topPadError") { putString("message", message) }

  private fun send(name: String, fill: WritableMap.() -> Unit = {}) {
    val context = view.context as ThemedReactContext
    val surface = UIManagerHelper.getSurfaceId(view)
    UIManagerHelper.getEventDispatcherForReactTag(context, view.id)
      ?.dispatchEvent(PadEvent(surface, view.id, name, Arguments.createMap().apply(fill)))
  }
}

private class PadEvent(surface: Int, view: Int, private val name: String, private val data: WritableMap) :
  Event<PadEvent>(surface, view) {
  override fun getEventName() = name

  // Merging events would lose results that arrive in the same frame.
  override fun canCoalesce() = false

  override fun getEventData() = data
}
