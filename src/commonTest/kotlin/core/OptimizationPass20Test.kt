package core

import java.nio.file.Files
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.*
import model.*
import presentation.viewmodel.EncounterRoomState
import presentation.viewmodel.SocialUiState

class OptimizationPass20Test {
    @Test fun throttleReservesOneConcurrentOperationAndUsesElapsedTime() {
        var now = 0L
        val throttle = Throttle(300) { now }
        val pool = Executors.newFixedThreadPool(8)
        val gate = CountDownLatch(1)
        try {
            val results = (1..32).map { pool.submit<Boolean> { gate.await(); throttle.shouldThrottle(ThrottleOp.LOGIN) } }
            gate.countDown()
            assertEquals(1, results.count { !it.get(2, TimeUnit.SECONDS) })
            now = 300
            assertFalse(throttle.shouldThrottle(ThrottleOp.LOGIN))
            throttle.reset(ThrottleOp.LOGIN)
            assertFalse(throttle.shouldThrottle(ThrottleOp.LOGIN))
        } finally { pool.shutdownNow() }
    }

    @Test fun zeroWeightEntriesStillHaveAnLruCountBound() = runBlocking {
        val cache = WeightedLoadCache<String>(10, maxEntries = 2) { 0 }
        cache.load("a") { "a" }; cache.load("b") { "b" }; cache.get("a")
        cache.load("c") { "c" }
        assertNull(cache.get("b")); assertEquals("a",cache.get("a")); assertEquals("c",cache.get("c"))
        cache.clear()
    }

    @Test fun directoryReadsPromoteRecentPagesWithoutExtendingTheirLease() {
        var now=1000L
        val session=SocialLocalCache(Files.createTempDirectory("directory-lru").toFile(), {now}).activate("42")
        val first=SocialFilters(query="0")
        for(i in 0..7)session.putDirectory(SocialFilters(query="$i"),SocialDirectory(),session.revision)
        assertNotNull(session.directory(first))
        session.putDirectory(SocialFilters(query="8"),SocialDirectory(),session.revision)
        assertNotNull(session.directory(first)); assertNull(session.directory(SocialFilters(query="1")))
        now+=20000; assertNull(session.directory(first))
    }

    @Test fun identicalDraftFlushDoesNotRepeatDurableWrites() {
        var writes=0
        val session=SocialLocalCache(Files.createTempDirectory("draft-noop").toFile(), writeFile={file,text ->
            writes++; AtomicHistoryFile.write(file,text)
        }).activate("42")
        session.saveDraft(session.today(),"fixture","v1");session.saveDraft(session.today(),"fixture","v1")
        assertEquals(1,writes)
        session.saveDraft(session.today(),"changed","v2");assertEquals(2,writes)
    }

    @Test fun emptyHistoryDecodeDoesNotTouchAccountStorageOrAliasIndexes() {
        val codec=HistoryMessageCodec(com.fasterxml.jackson.databind.ObjectMapper(),{error("storage touched")},{"unknown"})
        assertEquals(emptyList(),codec.decodeMessages("42",false,emptyList()))
        val directory=Files.createTempDirectory("empty-alias").toFile()
        val aliases=directory.resolve("message-id-aliases/private_2.history")
        aliases.parentFile.mkdirs();aliases.writeText("invalid fixture")
        assertTrue(MessageIdAliases.resolveAll(directory,"2",false,emptyList()).isEmpty())
    }

    @Test fun clearingStreamsDropsTheRestOfAnAlreadyCapturedBatch() = runBlocking {
        val scope=CoroutineScope(SupervisorJob()+Dispatchers.Default)
        val entered=CompletableDeferred<Unit>();val release=CompletableDeferred<Unit>();val finished=CompletableDeferred<Unit>()
        val applied=java.util.concurrent.CopyOnWriteArrayList<String>()
        val updates=ConflatedStreamUpdates(scope,50) { snapshot ->
            if(snapshot.id=="first"){entered.complete(Unit);release.await()}
            applied.add(snapshot.id)
            if(snapshot.id=="new")finished.complete(Unit)
        }
        try {
            updates.submit(AgentSnapshot("first","1",false));updates.submit(AgentSnapshot("stale","2",false))
            withTimeout(2000){entered.await()};updates.clear();release.complete(Unit)
            updates.submit(AgentSnapshot("new","3",true));withTimeout(2000){finished.await()}
            assertFalse("stale" in applied)
        } finally { release.complete(Unit);scope.cancel() }
    }

    @Test fun encounterCorrectionsReplacePriorRowsAndBlockedRoomsEraseMessages() {
        val old=EncounterMessage(1,"A","old",1,"id")
        val state=MutableStateFlow(SocialUiState(room=EncounterRoom(roomId="room",messages=listOf(old))))
        val merger=EncounterRoomState(state)
        merger.merge(EncounterRoom(roomId="room",messages=listOf(old.copy(content="corrected"))))
        assertEquals("corrected",state.value.room.messages.single().content)
        merger.merge(EncounterRoom(roomId="room",reason="BLOCKED",messages=listOf(old)))
        assertTrue(state.value.room.messages.isEmpty())
    }
}
