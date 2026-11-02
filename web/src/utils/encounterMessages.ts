import type { EncounterMessage, EncounterState } from '../types/social'

/** Sequence identifies a room row; a newer authoritative copy replaces the prior one. */
export function mergeEncounterMessages(previous: EncounterState, next: EncounterState): EncounterMessage[] {
  if (next.reason === 'BLOCKED') return []
  const retained = next.roomId && next.roomId === previous.roomId ? previous.messages : []
  const messages = new Map(retained.map(message => [message.seq, message]))
  for (const message of next.messages) messages.set(message.seq, message)
  return [...messages.values()].sort((a, b) => a.seq - b.seq)
}
