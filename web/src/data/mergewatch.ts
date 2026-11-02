import type { PrItem } from '../lib/prs'
import { api } from './api'

export interface MergewatchStatus {
  connected: boolean
  lastPushAt: string | null
}

export const mergewatch = {
  status: () => api<MergewatchStatus>('/integrations/mergewatch'),
  /** Issues a new token and revokes the previous one. */
  issueToken: () => api<{ token: string }>('/integrations/mergewatch/token', { method: 'POST' }).then((r) => r.token),
  disconnect: () => api('/integrations/mergewatch', { method: 'DELETE' }),
  prs: () => api<{ prs: PrItem[] }>('/integrations/mergewatch/prs').then((r) => r.prs),
  /** `markedSeen` is false when Mergewatch couldn't be told; the PR is hidden here either way. */
  snooze: (id: string) => api<{ markedSeen: boolean }>(`/integrations/mergewatch/prs/${encodeURIComponent(id)}/snooze`, { method: 'POST' }),
  unsnooze: (id: string) => api(`/integrations/mergewatch/prs/${encodeURIComponent(id)}/snooze`, { method: 'DELETE' }),
}
