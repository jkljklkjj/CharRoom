import { API_BASE, safeFetch } from './http'
import type { Group } from '../types/chat'

export interface GroupRequest {
  groupId: number
  groupName: string
  userId: number
  username: string
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const { ok, body: result } = await safeFetch<T>(`${API_BASE}/groups${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })
  if (!ok || result?.code !== 0 || result.data == null || result.data === false) {
    throw new Error(result?.code !== 0 ? result?.message : '')
  }
  return result.data
}

export const createGroup = (name: string, description: string) => request<number>('', { name, description })
export const findGroup = (id: string) => request<Group>(`/${encodeURIComponent(id)}`)
export const listGroupMemberships = () => request<Group[]>('')
export const requestGroupMembership = (id: string) => request<'JOINED' | 'PENDING'>(`/${encodeURIComponent(id)}/join-request`, {})
export const listGroupRequests = () => request<GroupRequest[]>('/requests/details')
export const decideGroupRequest = (item: GroupRequest, accept: boolean) =>
  request<boolean>(`/requests/${accept ? 'accept' : 'reject'}`, { groupId: String(item.groupId), userId: String(item.userId) })
