import { useCallback, useEffect, useState } from 'react'
import { calendar, type CalendarStatus } from '../data/calendar'
import type { AgendaEvent } from '../lib/agenda'
import { fromDateKey, toDateKey } from '../lib/dates'

export const AGENDA_DAYS = 7
const POLL_MS = 5 * 60_000

/** Google Calendar events from local midnight today, re-read every 5 minutes and when the tab comes back into view. */
export function useAgenda() {
  const [status, setStatus] = useState<CalendarStatus | null>(null)
  const [events, setEvents] = useState<AgendaEvent[]>([])

  const refresh = useCallback(
    () =>
      calendar
        .status()
        .then((connection) => {
          setStatus(connection.status)
          if (connection.status !== 'connected') return setEvents([])
          return calendar.agenda(fromDateKey(toDateKey(new Date())), AGENDA_DAYS).then(setEvents)
        })
        // Keep what's on screen; a 409 means Google refused the token, which the next status read shows.
        .catch(() => {}),
    [],
  )

  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => void refresh(), POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  return { status, events, refresh }
}
