import { describe, expect, it } from 'vitest'
import { sortPrs, type PrItem } from './prs'

const pr = (id: string, extra: Partial<PrItem> = {}): PrItem => ({
  id,
  repo: 'acme/web',
  number: 1,
  title: id,
  url: 'https://github.com/acme/web/pull/1',
  status: 'review',
  section: 'needs',
  role: 'reviewer',
  reason: '',
  unreadCount: 0,
  latestEventId: 0,
  lastActivityAt: '2026-11-01T09:00:00.000Z',
  snoozed: false,
  ...extra,
})

describe('sortPrs', () => {
  it('puts PRs that need you above ones that are waiting, most blocking first', () => {
    const sorted = sortPrs([
      pr('waiting', { section: 'waiting', status: 'waiting' }),
      pr('stale', { status: 'stale' }),
      pr('review'),
      pr('failed', { status: 'failed', role: 'author' }),
      pr('running', { section: 'waiting', status: 'running' }),
    ])
    expect(sorted.map((p) => p.id)).toEqual(['failed', 'review', 'stale', 'running', 'waiting'])
  })

  it('breaks ties by unread count, then most recent activity', () => {
    const sorted = sortPrs([
      pr('old', { lastActivityAt: '2026-10-01T09:00:00.000Z' }),
      pr('new', { lastActivityAt: '2026-11-02T09:00:00.000Z' }),
      pr('unread', { unreadCount: 2, lastActivityAt: '2026-09-01T09:00:00.000Z' }),
    ])
    expect(sorted.map((p) => p.id)).toEqual(['unread', 'new', 'old'])
  })
})
