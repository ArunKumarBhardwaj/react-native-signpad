package com.signpad

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import java.io.IOException
import java.net.URL

object ImageLoader {
  /** Larger pictures are read at reduced size: a 12 MP photo needs 48 MB otherwise. */
  private const val MAX_SIDE = 2048

  /** Reads data URLs, files, content and web addresses, and packaged drawables. Call off the main thread. */
  fun load(context: Context, uri: String): Bitmap {
    val bytes = read(context, uri)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    val options = BitmapFactory.Options().apply { inSampleSize = 1 }
    while (maxOf(bounds.outWidth, bounds.outHeight) / options.inSampleSize > MAX_SIDE) options.inSampleSize *= 2
    val bitmap =
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        ?: throw IOException("Not a PNG, JPEG or WebP image: ${uri.take(60)}")
    return upright(bitmap, bytes)
  }

  private fun read(context: Context, uri: String): ByteArray {
    if (uri.startsWith("data:")) return Base64.decode(uri.substringAfter(','), Base64.DEFAULT)
    if (uri.startsWith("http://") || uri.startsWith("https://")) {
      val connection = URL(uri).openConnection().apply {
        connectTimeout = 15_000
        readTimeout = 15_000
      }
      return connection.getInputStream().use { it.readBytes() }
    }
    val stream =
      when {
        uri.startsWith("/") -> context.contentResolver.openInputStream(Uri.parse("file://$uri"))
        uri.contains("://") -> context.contentResolver.openInputStream(Uri.parse(uri))
        else -> context.resources.openRawResource(drawable(context, uri))
      } ?: throw IOException("Could not open $uri")
    return stream.use { it.readBytes() }
  }

  /** In release builds `require('./image.png')` arrives as a drawable name. */
  @SuppressLint("DiscouragedApi")
  private fun drawable(context: Context, name: String): Int {
    val id = context.resources.getIdentifier(name, "drawable", context.packageName)
    if (id == 0) throw IOException("Could not find the image $name")
    return id
  }

  private fun upright(bitmap: Bitmap, bytes: ByteArray): Bitmap {
    val orientation =
      runCatching { ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }
        .getOrDefault(1)
    val degrees =
      when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> return bitmap
      }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, Matrix().apply { postRotate(degrees) }, true)
  }
}
