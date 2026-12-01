export type InviteKind = 'friend' | 'group'

export function inviteId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return ''
  return Number(value) <= 2147483647 ? value : ''
}

export function contactInvite(origin: string, kind: InviteKind, id: string): string {
  const url = new URL('/app', origin)
  url.searchParams.set(kind, id)
  return url.href
}

export function inviteQuery(query: Record<string, unknown>) {
  const friend = inviteId(query.friend)
  const group = inviteId(query.group)
  return friend ? { friend } : group ? { group } : {}
}
