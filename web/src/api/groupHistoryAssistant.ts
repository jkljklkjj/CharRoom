import { API_BASE, safeFetch } from './http'

export interface GroupHistorySource {
  id: string
  seqId: string
  senderId: string
  timestamp: number
  text: string
}

export interface GroupHistoryAnswer {
  answer: string
  sources: GroupHistorySource[]
  examined: number
}

async function request<T>(group: string, path: string, init: RequestInit): Promise<T> {
  const { ok, body } = await safeFetch<T>(`${API_BASE}/groups/${encodeURIComponent(group)}/history-assistant${path}`, init)
  if (!ok || body?.code !== 0 || body.data == null) {
    throw new Error(body?.code !== 0 ? body?.message : '')
  }
  return body.data
}

export function askGroupHistory(group: string, text: string, signal: AbortSignal) {
  return request<GroupHistoryAnswer>(group, '', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text })
  })
}

export function readGroupSource(group: string, source: GroupHistorySource, signal: AbortSignal) {
  const query = new URLSearchParams({ seqId: source.seqId, messageId: source.id })
  return request<GroupHistorySource[]>(group, `/context?${query}`, { signal })
}
