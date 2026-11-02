import type { AgendaEvent } from '../lib/agenda'
import { api } from './api'

export type CalendarStatus = 'not_connected' | 'connected' | 'expired'

export interface CalendarConnection {
  /** False when the API has no Google client credentials. */
  configured: boolean
  status: CalendarStatus
  email: string | null
}

/** A full-page navigation, since it ends on Google's consent screen. */
export const CALENDAR_CONNECT_URL = '/api/integrations/google-calendar/connect'

export const calendar = {
  status: () => api<CalendarConnection>('/integrations/google-calendar'),
  disconnect: () => api('/integrations/google-calendar', { method: 'DELETE' }),
  agenda: (from: Date, days: number) => {
    const params = new URLSearchParams({ from: from.toISOString(), days: String(days), tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
    return api<{ events: AgendaEvent[] }>(`/integrations/google-calendar/agenda?${params}`).then((r) => r.events)
  },
}
