import { addDays, fromDateKey, toDateKey } from './dates'

export interface AgendaEvent {
  id: string
  title: string
  /** ISO instant, or `YYYY-MM-DD` for all-day events (end is exclusive). */
  start: string
  end: string
  allDay: boolean
  location: string | null
  url: string | null
  meetUrl: string | null
}

export interface AgendaDay {
  key: string
  label: string
  events: AgendaEvent[]
}

const startOfDay = (d: Date) => fromDateKey(toDateKey(d))

function overlapsDay(e: AgendaEvent, day: Date): boolean {
  const dayStart = startOfDay(day).getTime()
  const dayEnd = addDays(startOfDay(day), 1).getTime()
  const start = e.allDay ? fromDateKey(e.start).getTime() : new Date(e.start).getTime()
  const end = e.allDay ? fromDateKey(e.end).getTime() : new Date(e.end).getTime()
  // A zero-length event still belongs to the day it starts in.
  return start < dayEnd && (end > dayStart || (start === end && start >= dayStart))
}

/** Events on one local day, all-day ones first, then by start time. */
export function eventsOn(events: AgendaEvent[], day: Date): AgendaEvent[] {
  return events
    .filter((e) => overlapsDay(e, day))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || new Date(a.start).getTime() - new Date(b.start).getTime())
}

/** Splits events into local days starting today; days with nothing on are left out, except today. */
export function groupAgenda(events: AgendaEvent[], now: Date, days = 7): AgendaDay[] {
  const result: AgendaDay[] = []
  for (let i = 0; i < days; i++) {
    const day = addDays(startOfDay(now), i)
    const list = eventsOn(events, day)
    if (i > 0 && list.length === 0) continue
    const label =
      i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : day.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
    result.push({ key: toDateKey(day), label, events: list })
  }
  return result
}

export const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export function timeRange(e: AgendaEvent): string {
  return e.allDay ? 'All day' : `${time(e.start)} – ${time(e.end)}`
}

export type EventPhase = 'past' | 'now' | 'upcoming'

export function eventPhase(e: AgendaEvent, now: Date): EventPhase {
  if (e.allDay) return 'upcoming'
  const t = now.getTime()
  if (new Date(e.end).getTime() <= t) return 'past'
  return new Date(e.start).getTime() <= t ? 'now' : 'upcoming'
}
