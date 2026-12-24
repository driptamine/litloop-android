package expo.modules.phonemusic

import android.content.ContentUris
import android.provider.MediaStore.Audio.Media
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PhoneMusicModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LitLoopPhoneMusic")

    AsyncFunction("page") { offset: Int, query: String? ->
      val context = requireNotNull(appContext.reactContext)
      val collection = Media.EXTERNAL_CONTENT_URI
      val columns = arrayOf(Media._ID, Media.DISPLAY_NAME, Media.TITLE, Media.ARTIST, Media.DURATION, Media.MIME_TYPE, Media.SIZE)
      val pageSize = 60
      val tracks = mutableListOf<Map<String, Any?>>()
      var nextOffset: Int? = null
      require(offset >= 0)
      val term = query.orEmpty().trim()
      context.contentResolver.query(
        collection, columns, "${Media.IS_MUSIC} != 0", null,
        "${Media.DATE_ADDED} DESC, ${Media._ID} DESC"
      )?.use { cursor ->
        if (cursor.moveToPosition(offset)) {
          do {
            val id = cursor.getLong(0)
            val uri = ContentUris.withAppendedId(collection, id).toString()
            val filename = cursor.getString(1)?.takeIf { it.isNotBlank() } ?: "track-$id"
            val title = cursor.getString(2)?.trim()?.takeIf { it.isNotEmpty() && it != "<unknown>" }
              ?: filename.substringBeforeLast('.')
            val artist = cursor.getString(3)?.trim()?.takeIf { it.isNotEmpty() && it != "<unknown>" }
            if (term.isNotEmpty() && !title.contains(term, ignoreCase = true) &&
              artist?.contains(term, ignoreCase = true) != true && !filename.contains(term, ignoreCase = true)) continue
            if (tracks.size == pageSize) {
              nextOffset = cursor.position
              break
            }
            tracks.add(mapOf(
              "id" to uri,
              "uri" to uri,
              "filename" to filename,
              "title" to title,
              "artist" to artist,
              "duration" to cursor.getLong(4) / 1000.0,
              "mimeType" to (cursor.getString(5) ?: "application/octet-stream"),
              "size" to cursor.getLong(6).coerceAtLeast(0)
            ))
          } while (cursor.moveToNext())
        }
      }
      mapOf("items" to tracks, "nextOffset" to nextOffset)
    }
  }
}
