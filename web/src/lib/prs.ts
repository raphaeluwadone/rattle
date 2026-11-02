export type PrStatus = 'failed' | 'changes' | 'conflict' | 'stale' | 'review' | 'running' | 'waiting' | 'manual' | 'approved'

/** A PR mirrored from Mergewatch. Read-only here: Mergewatch decides when it appears and leaves. */
export interface PrItem {
  id: string
  repo: string
  number: number
  title: string
  url: string
  status: PrStatus
  section: 'needs' | 'waiting'
  role: string
  reason: string
  unreadCount: number
  latestEventId: number
  lastActivityAt: string
  /** Ticked off here; hidden until Mergewatch reports something new. */
  snoozed: boolean
}

export const STATUS_LABEL: Record<PrStatus, string> = {
  failed: 'Checks failing',
  conflict: 'Merge conflict',
  changes: 'Changes requested',
  review: 'Review requested',
  stale: 'Gone quiet',
  running: 'Checks running',
  waiting: 'Waiting on others',
  manual: 'Watching',
  approved: 'Approved',
}

// Blocked on you first, then someone waiting on you, then things that have gone quiet.
const RANK: Record<PrStatus, number> = {
  failed: 0,
  conflict: 1,
  changes: 2,
  review: 3,
  stale: 4,
  running: 5,
  waiting: 6,
  approved: 7,
  manual: 8,
}

export function sortPrs(prs: PrItem[]): PrItem[] {
  return [...prs].sort(
    (a, b) =>
      (a.section === b.section ? 0 : a.section === 'needs' ? -1 : 1) ||
      RANK[a.status] - RANK[b.status] ||
      b.unreadCount - a.unreadCount ||
      b.lastActivityAt.localeCompare(a.lastActivityAt),
  )
}
