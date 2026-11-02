package presentation.viewmodel

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import model.EncounterMessage
import model.EncounterRoom

/** Merge the current room only; a blocked or replaced room cannot inherit old messages. */
internal class EncounterRoomState(private val mutable: MutableStateFlow<SocialUiState>) {
    fun merge(room: EncounterRoom) {
        mutable.update { old ->
            val messages =
                if (room.reason == "BLOCKED") emptyList()
                else if (room.roomId != null && room.roomId == old.room.roomId)
                    (old.room.messages + room.messages)
                        .associateBy(EncounterMessage::seq).values
                        .sortedBy(EncounterMessage::seq)
                else room.messages
            old.copy(room = room.copy(messages = messages))
        }
    }
}
