package core

import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import kotlin.test.*
import kotlinx.coroutines.*

class ImageResponseBytesTest {
    @Test
    fun acceptsExactLimitWithoutTrustingReportedLength() = runBlocking {
        val bytes = byteArrayOf(1, 2, 3, 4)
        assertContentEquals(bytes, ByteArrayInputStream(bytes).readImageResponseBytes(-1, 4))
        assertContentEquals(bytes, ByteArrayInputStream(bytes).readImageResponseBytes(1, 4))
        assertContentEquals(
            byteArrayOf(),
            ByteArrayInputStream(byteArrayOf()).readImageResponseBytes(-1, 4),
        )
    }

    @Test
    fun rejectsOversizeHeaderWithoutReadingBody() = runBlocking<Unit> {
        val input =
            object : InputStream() {
                override fun read(): Int = error("Body should not be read")
            }
        assertFailsWith<IOException> { input.readImageResponseBytes(5, 4) }
    }

    @Test
    fun unknownOrFalseLengthCannotDrainAnOversizeResponse() = runBlocking {
        for (reported in listOf(-1L, 1L)) {
            val input = ByteArrayInputStream(ByteArray(100))
            assertFailsWith<IOException> { input.readImageResponseBytes(reported, 4) }
            assertEquals(95, input.available())
        }
    }

    @Test
    fun cancellationDuringReadStopsBeforeReadingAgain() = runBlocking {
        val job = Job()
        var reads = 0
        val input =
            object : InputStream() {
                override fun read(): Int = error("Unexpected single-byte read")

                override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
                    reads++
                    job.cancel()
                    buffer[offset] = 1
                    return 1
                }
            }
        assertFailsWith<CancellationException> {
            withContext(job) { input.readImageResponseBytes(-1, 4) }
        }
        assertEquals(1, reads)
    }
}
