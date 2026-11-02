import { describe, expect, it } from 'vitest'
import { eventPhase, groupAgenda, type AgendaEvent } from './agenda'

const NOW = new Date(2026, 10, 2, 10, 0)
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m).toISOString()

const ev = (id: string, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id,
  title: id,
  start: at(2, 9),
  end: at(2, 9, 30),
  allDay: false,
  location: null,
  url: null,
  meetUrl: null,
  ...extra,
})

const shape = (days: ReturnType<typeof groupAgenda>) => days.map((d) => [d.label, d.events.map((e) => e.id)])

describe('groupAgenda', () => {
  it('always shows today, puts all-day events first, and skips empty later days', () => {
    const days = groupAgenda(
      [
        ev('lunch', { start: at(2, 12), end: at(2, 13) }),
        ev('standup'),
        ev('offsite', { allDay: true, start: '2026-11-02', end: '2026-11-04' }),
        ev('dentist', { start: at(5, 15), end: at(5, 16) }),
      ],
      NOW,
    )
    expect(shape(days)).toEqual([
      ['Today', ['offsite', 'standup', 'lunch']],
      ['Tomorrow', ['offsite']],
      [days[2]!.label, ['dentist']],
    ])
  })

  it('keeps an empty today so the strip can say nothing is on', () => {
    expect(shape(groupAgenda([], NOW))).toEqual([['Today', []]])
  })

  it('shows an event that runs past midnight on both days', () => {
    const late = ev('release', { start: at(2, 23), end: at(3, 1) })
    expect(shape(groupAgenda([late], NOW))).toEqual([
      ['Today', ['release']],
      ['Tomorrow', ['release']],
    ])
  })
})

describe('eventPhase', () => {
  it('tells past, current and upcoming events apart', () => {
    expect(eventPhase(ev('a', { start: at(2, 8), end: at(2, 9) }), NOW)).toBe('past')
    expect(eventPhase(ev('b', { start: at(2, 9, 45), end: at(2, 10, 30) }), NOW)).toBe('now')
    expect(eventPhase(ev('c', { start: at(2, 11), end: at(2, 12) }), NOW)).toBe('upcoming')
  })
})
