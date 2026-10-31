package core

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal const val MAX_IMAGE_RESPONSE_BYTES = 32 * 1024 * 1024

/** Bounds encoded image memory even when Content-Length is absent or inaccurate. */
internal suspend fun InputStream.readImageResponseBytes(
    contentLength: Long = -1,
    limit: Int = MAX_IMAGE_RESPONSE_BYTES,
): ByteArray {
    require(limit > 0)
    val context = currentCoroutineContext()
    context.ensureActive()
    checkImageResponseSize(contentLength, limit)
    val output = ByteArrayOutputStream(minOf(limit, DEFAULT_BUFFER_SIZE))
    val buffer = ByteArray(minOf(limit, DEFAULT_BUFFER_SIZE))
    while (true) {
        context.ensureActive()
        // Probe only one byte beyond the limit, rather than draining a rejected response.
        val length = minOf(buffer.size.toLong(), limit.toLong() - output.size() + 1).toInt()
        val count = read(buffer, 0, length)
        context.ensureActive()
        if (count < 0) return output.toByteArray()
        if (count == 0) {
            val next = read()
            context.ensureActive()
            if (next < 0) return output.toByteArray()
            checkImageResponseSize(output.size().toLong() + 1, limit)
            output.write(next)
        } else {
            checkImageResponseSize(output.size().toLong() + count, limit)
            output.write(buffer, 0, count)
        }
    }
}

private fun checkImageResponseSize(size: Long, limit: Int) {
    if (size > limit) throw IOException("Image response exceeds $limit bytes")
}
