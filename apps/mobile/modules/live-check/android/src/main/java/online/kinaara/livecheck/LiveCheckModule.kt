package online.kinaara.livecheck

import android.graphics.Bitmap
import android.graphics.Matrix
import android.util.Log
import android.view.WindowManager
import com.facebook.react.bridge.ReactContext
import com.oney.WebRTCModule.WebRTCModule
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.tensorflow.lite.Interpreter
import org.webrtc.VideoFrame
import org.webrtc.VideoSink
import org.webrtc.VideoTrack
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Live's nudity check in the Android app (stage 29d, D171): the web app's model (nsfwjs's
 * MobileNetV2, MIT), converted to TFLite by the check-model workflow, on LiteRT.
 *
 * JS asks for one look at a time at the other person's video (src/calls/check.ts). A sink on that
 * remote track copies the next frame to memory when a look asks for one and lets go of it at once:
 * a hardware decoder can't deliver a frame while another is held. A look classifies the whole
 * frame at 224 x 224, upright, as the web app does (pixels / 255; five classes: drawing, hentai,
 * neutral, porn, sexy) and returns porn and hentai together, with the share of the frame that's
 * skin-coloured (D172: the YCbCr rule, as src/calls/checkRunner.ts has it). A frame with enough
 * skin goes to Marqo's nsfw-image-detection-384 (D174; Apache-2.0, a ViT-tiny, converted by the
 * check-confirm workflow), upright and scaled to 384 x 384 (bilinear, -1 to 1), whole and as its
 * centre square, the higher NSFW probability counting (D184); loaded the first time it's needed.
 * A look Marqo puts past its line keeps its frame (src/calls/checkRunner.ts decides from the last
 * three looks whether to fire, D185), at most 640 pixels on its long side, as a JPEG in the app's
 * cache for the server's stills; stills older than two minutes are deleted with each new one, at
 * stop() and at ready().
 */
class LiveCheckModule : Module() {
  private var interpreter: Interpreter? = null
  private val input: ByteBuffer = ByteBuffer.allocateDirect(4 * SIZE * SIZE * 3).order(ByteOrder.nativeOrder())
  private val output = Array(1) { FloatArray(CLASSES) }
  private var confirmInterpreter: Interpreter? = null
  private val confirmInput: ByteBuffer =
    ByteBuffer.allocateDirect(4 * CONFIRM_SIZE * CONFIRM_SIZE * 3).order(ByteOrder.nativeOrder())
  private val confirmOutput = Array(1) { FloatArray(2) }
  private var sink: FrameSink? = null
  private var track: VideoTrack? = null
  private var trackKey: String? = null
  private var stills = 0

  override fun definition() = ModuleDefinition {
    Name("LiveCheck")

    // Off Expo's one shared queue: a look waits for a frame (up to WAIT_MS) and every module's
    // async functions share that queue's single thread.
    AsyncFunction("ready") Coroutine { -> withContext(Dispatchers.IO) { ready() } }

    AsyncFunction("look") Coroutine { pcId: Int, trackId: String, minSkin: Double, confirmThreshold: Double, sure: Double ->
      withContext(Dispatchers.IO) { look(pcId, trackId, minSkin, confirmThreshold, sure) }
    }

    AsyncFunction("stop") Coroutine { -> withContext(Dispatchers.IO) { stop() } }

    // A line from the check's JavaScript in the phone's log, for device passes (D185): numbers and
    // codes only (src/calls/session.ts). Release builds don't log JavaScript's console.
    Function("note") { line: String -> Log.i(TAG, line.take(160)) }

    // Live's calls stay out of screenshots, screen recordings and the recent-apps preview (T38,
    // D179): FLAG_SECURE on the app's window while the other person's video is on screen
    // (src/calls/screenGuard.ts). False when there's no window to protect.
    AsyncFunction("protectScreen") { on: Boolean ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction false
      if (on) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
      true
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      stop()
      synchronized(this@LiveCheckModule) {
        interpreter?.close()
        interpreter = null
        confirmInterpreter?.close()
        confirmInterpreter = null
      }
    }
  }

  @Synchronized
  private fun ready() {
    if (interpreter != null) return
    val loaded = Interpreter(asset(MODEL), Interpreter.Options().setNumThreads(2))
    input.rewind()
    repeat(SIZE * SIZE * 3) { input.putFloat(0f) }
    input.rewind()
    loaded.run(input, output) // the first run allocates and warms up
    interpreter = loaded
    deleteStills(0) // anything an earlier run of the app left
  }

  private fun asset(name: String): ByteBuffer {
    val context = appContext.reactContext ?: throw IllegalStateException("The app isn't ready")
    val bytes = context.assets.open(name).use { it.readBytes() }
    val buffer = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder())
    buffer.put(bytes)
    buffer.rewind()
    return buffer
  }

  /** The second opinion's interpreter, the first time a look needs it (warmed up). */
  private fun confirmReady(): Interpreter {
    confirmInterpreter?.let { return it }
    val loaded = Interpreter(asset(CONFIRM_MODEL), Interpreter.Options().setNumThreads(2))
    confirmInput.rewind()
    repeat(CONFIRM_SIZE * CONFIRM_SIZE * 3) { confirmInput.putFloat(0f) }
    confirmInput.rewind()
    loaded.run(confirmInput, confirmOutput)
    confirmInterpreter = loaded
    return loaded
  }

  /** The second opinion's NSFW probability for an upright frame (scaled to 384 x 384, -1 to 1). */
  private fun confirmOf(model: Interpreter, upright: Bitmap): Double {
    val scaled = Bitmap.createScaledBitmap(upright, CONFIRM_SIZE, CONFIRM_SIZE, true)
    val pixels = IntArray(CONFIRM_SIZE * CONFIRM_SIZE)
    scaled.getPixels(pixels, 0, CONFIRM_SIZE, 0, 0, CONFIRM_SIZE, CONFIRM_SIZE)
    if (scaled !== upright) scaled.recycle()
    confirmInput.rewind()
    for (p in pixels) {
      confirmInput.putFloat(((p shr 16) and 0xff) / 127.5f - 1f)
      confirmInput.putFloat(((p shr 8) and 0xff) / 127.5f - 1f)
      confirmInput.putFloat((p and 0xff) / 127.5f - 1f)
    }
    confirmInput.rewind()
    model.run(confirmInput, confirmOutput)
    return confirmOutput[0][CONFIRM_NSFW].toDouble()
  }

  /** The upright frame's centre square (the caller recycles it): the shape Marqo was trained on. */
  private fun centreOf(upright: Bitmap): Bitmap {
    val side = min(upright.width, upright.height)
    return Bitmap.createBitmap(upright, (upright.width - side) / 2, (upright.height - side) / 2, side, side)
  }

  @Synchronized
  private fun look(
    pcId: Int,
    trackId: String,
    minSkin: Double,
    confirmThreshold: Double,
    sure: Double,
  ): Map<String, Any?>? {
    ready()
    val model = interpreter ?: return null
    val frames = attach(pcId, trackId) ?: return null
    val grab = frames.grab(WAIT_MS) ?: return null // no picture yet
    try {
      val skin = fillInput(grab.small!!, grab.rotation)
      model.run(input, output)
      val probabilities = output[0]
      val score = min(1f, probabilities[PORN] + probabilities[HENTAI]).toDouble()
      var confirm: Double? = null
      var still: String? = null
      if (skin >= minSkin) {
        val second = confirmReady()
        val bitmap = upright(grab.big!!, grab.rotation)
        try {
          val whole = confirmOf(second, bitmap)
          val p = if (whole >= sure) {
            whole
          } else {
            val square = centreOf(bitmap)
            try {
              max(whole, confirmOf(second, square))
            } finally {
              if (square !== bitmap) square.recycle()
            }
          }
          confirm = p
          if (p >= confirmThreshold) still = writeStill(bitmap)
        } finally {
          bitmap.recycle()
        }
      }
      // One line a look, numbers only (never a picture), for device passes over adb (D184): logcat
      // stays on the phone, and other apps can't read it.
      Log.i(TAG, "look score=%.3f skin=%.3f confirm=%s kept=%b".format(score, skin, confirm?.let { "%.3f".format(it) } ?: "-", still != null))
      return mapOf("score" to score, "skin" to skin, "confirm" to confirm, "still" to still)
    } finally {
      grab.release()
    }
  }

  @Synchronized
  private fun stop() {
    detach()
    deleteStills(STILL_LIFE_MS)
  }

  /**
   * A sink on this remote track. react-native-webrtc keeps its tracks in maps it changes on its own
   * executor (private to it) when connections and tracks come and go; by a live call they've settled,
   * and a lookup that misses only skips one look. Adding and removing sinks is thread-safe in libwebrtc.
   */
  private fun attach(pcId: Int, trackId: String): FrameSink? {
    val key = "$pcId/$trackId"
    if (key == trackKey) return sink
    detach()
    // reactContext is a plain Context to Expo: React's own holds react-native-webrtc's module.
    val react = appContext.reactContext as? ReactContext ?: return null
    val webrtc = react.getNativeModule(WebRTCModule::class.java) ?: return null
    val found = webrtc.getTrack(pcId, trackId) as? VideoTrack ?: return null
    val newSink = FrameSink()
    found.addSink(newSink)
    track = found
    sink = newSink
    trackKey = key
    return newSink
  }

  private fun detach() {
    val oldTrack = track
    val oldSink = sink
    track = null
    sink = null
    trackKey = null
    if (oldTrack != null && oldSink != null) {
      try {
        oldTrack.removeSink(oldSink)
      } catch (_: Exception) {
        // The track went with the call.
      }
    }
  }

  /**
   * The model's input: the frame upright, RGB, 0 to 1 (BT.601 video range, as WebRTC's frames are).
   * Returns the share of its pixels that are skin-coloured.
   */
  private fun fillInput(frame: VideoFrame.I420Buffer, rotation: Int): Double {
    val w = frame.width
    val h = frame.height
    var skin = 0
    input.rewind()
    for (oy in 0 until SIZE) {
      for (ox in 0 until SIZE) {
        val sx: Int
        val sy: Int
        when (rotation) {
          90 -> { sx = oy; sy = h - 1 - ox }
          180 -> { sx = w - 1 - ox; sy = h - 1 - oy }
          270 -> { sx = w - 1 - oy; sy = ox }
          else -> { sx = ox; sy = oy }
        }
        val rgb = rgbAt(frame, sx, sy)
        val r = (rgb shr 16) and 0xff
        val g = (rgb shr 8) and 0xff
        val b = rgb and 0xff
        if (isSkin(r, g, b)) skin += 1
        input.putFloat(r / 255f)
        input.putFloat(g / 255f)
        input.putFloat(b / 255f)
      }
    }
    input.rewind()
    return skin.toDouble() / (SIZE * SIZE)
  }

  /** The frame upright, as a bitmap (the caller recycles it). */
  private fun upright(frame: VideoFrame.I420Buffer, rotation: Int): Bitmap {
    val w = frame.width
    val h = frame.height
    val pixels = IntArray(w * h)
    for (py in 0 until h) {
      for (px in 0 until w) {
        pixels[py * w + px] = rgbAt(frame, px, py) or (0xff shl 24)
      }
    }
    var bitmap = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
    if (rotation != 0) {
      val upright = Bitmap.createBitmap(bitmap, 0, 0, w, h, Matrix().apply { postRotate(rotation.toFloat()) }, true)
      bitmap.recycle()
      bitmap = upright
    }
    return bitmap
  }

  /** An upright frame as a JPEG in the app's cache; its file:// address for the upload. */
  private fun writeStill(bitmap: Bitmap): String {
    deleteStills(STILL_LIFE_MS)
    val dir = stillsDir().apply { mkdirs() }
    stills += 1
    val file = File(dir, "still-${System.currentTimeMillis()}-$stills.jpg")
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, STILL_QUALITY, it) }
    return "file://${file.absolutePath}"
  }

  private fun stillsDir(): File =
    File(appContext.reactContext?.cacheDir ?: throw IllegalStateException("The app isn't ready"), "live-check")

  private fun deleteStills(olderThanMs: Long) {
    val dir = try { stillsDir() } catch (_: IllegalStateException) { return }
    val before = System.currentTimeMillis() - olderThanMs
    dir.listFiles()?.filter { it.lastModified() <= before }?.forEach { it.delete() }
  }

  private companion object {
    const val TAG = "LiveCheck"
    const val MODEL = "nsfw_mobilenet_v2.tflite"
    const val CONFIRM_MODEL = "nsfw_vit_tiny_384.tflite"
    const val CONFIRM_SIZE = 384
    const val CONFIRM_NSFW = 0 // the second opinion's classes: NSFW, SFW
    const val SIZE = 224
    const val CLASSES = 5
    const val HENTAI = 1
    const val PORN = 3
    const val MAX_STILL_SIDE = 640
    const val STILL_QUALITY = 85
    const val STILL_LIFE_MS = 120_000L
    const val WAIT_MS = 1_500L

    /** Skin-coloured (D172): YCbCr chroma in Cb 77-127 and Cr 133-173 (Chai and Ngan), any brightness. */
    fun isSkin(r: Int, g: Int, b: Int): Boolean {
      val cb = 128f - 0.168736f * r - 0.331264f * g + 0.5f * b
      val cr = 128f + 0.5f * r - 0.418688f * g - 0.081312f * b
      return cb in 77f..127f && cr in 133f..173f
    }

    /** One pixel of an I420 frame as 0xRRGGBB (BT.601, video range). */
    fun rgbAt(frame: VideoFrame.I420Buffer, x: Int, y: Int): Int {
      val c = (frame.dataY.get(y * frame.strideY + x).toInt() and 0xff) - 16
      val d = (frame.dataU.get((y shr 1) * frame.strideU + (x shr 1)).toInt() and 0xff) - 128
      val e = (frame.dataV.get((y shr 1) * frame.strideV + (x shr 1)).toInt() and 0xff) - 128
      val r = (1.164f * c + 1.596f * e).roundToInt().coerceIn(0, 255)
      val g = (1.164f * c - 0.392f * d - 0.813f * e).roundToInt().coerceIn(0, 255)
      val b = (1.164f * c + 2.017f * d).roundToInt().coerceIn(0, 255)
      return (r shl 16) or (g shl 8) or b
    }

    /** A scaled copy of the whole frame in memory: never the decoder's own buffer. */
    fun copy(buffer: VideoFrame.Buffer, width: Int, height: Int): VideoFrame.I420Buffer {
      val scaled = buffer.cropAndScale(0, 0, buffer.width, buffer.height, width, height)
      try {
        return scaled.toI420() ?: throw IllegalStateException("The frame couldn't be read")
      } finally {
        scaled.release()
      }
    }

    /** The still's size: the long side at most MAX_STILL_SIDE, both even. */
    fun stillSize(width: Int, height: Int): Pair<Int, Int> {
      val scale = min(1.0, MAX_STILL_SIDE.toDouble() / max(width, height))
      return ((width * scale).roundToInt() and 1.inv()).coerceAtLeast(2) to
        ((height * scale).roundToInt() and 1.inv()).coerceAtLeast(2)
    }
  }

  /** One frame, copied twice: 224 x 224 for the model and a still's size. */
  private class Grab {
    val done = CountDownLatch(1)
    @Volatile var small: VideoFrame.I420Buffer? = null
    @Volatile var big: VideoFrame.I420Buffer? = null
    @Volatile var rotation = 0

    fun release() {
      small?.release()
      small = null
      big?.release()
      big = null
    }
  }

  /** Copies the next frame when asked; otherwise lets every frame go by untouched. */
  private class FrameSink : VideoSink {
    private val lock = Any()
    private var waiting: Grab? = null

    override fun onFrame(frame: VideoFrame) {
      val grab = synchronized(lock) { waiting.also { waiting = null } } ?: return
      try {
        val buffer = frame.buffer
        grab.small = copy(buffer, SIZE, SIZE)
        val (w, h) = stillSize(buffer.width, buffer.height)
        grab.big = copy(buffer, w, h)
        grab.rotation = frame.rotation
      } catch (_: Throwable) {
        grab.release()
      } finally {
        grab.done.countDown()
      }
    }

    /** The next frame within `timeoutMs`, or null (no picture: a paused or frozen video). */
    fun grab(timeoutMs: Long): Grab? {
      val grab = Grab()
      synchronized(lock) { waiting = grab }
      if (!grab.done.await(timeoutMs, TimeUnit.MILLISECONDS)) {
        val untaken = synchronized(lock) { (waiting === grab).also { if (it) waiting = null } }
        if (untaken) return null
        grab.done.await() // a frame is being copied: it's nearly done
      }
      if (grab.small != null && grab.big != null) return grab
      grab.release()
      return null
    }
  }
}
