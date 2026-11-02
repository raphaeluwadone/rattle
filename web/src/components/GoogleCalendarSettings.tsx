import { CalendarBlank } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { calendar, CALENDAR_CONNECT_URL, type CalendarConnection } from '../data/calendar'
import { cx } from '../lib/cx'
import styles from './SettingsModal.module.css'
import ui from './ui.module.css'

/** Mounted only while Settings is open. */
export function GoogleCalendarSettings({ onChange }: { onChange: () => void }) {
  const [connection, setConnection] = useState<CalendarConnection | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    calendar
      .status()
      .then(setConnection)
      .catch(() => setError("Couldn't check the calendar connection."))
  }, [])

  const disconnect = () =>
    calendar.disconnect().then(
      () => {
        setConnection((c) => c && { ...c, status: 'not_connected', email: null })
        onChange()
      },
      () => setError('That didn’t work. Try again.'),
    )

  return (
    <div className={styles.integration}>
      {connection?.status === 'connected' ? (
        <>
          <div className={styles.toggleRow}>
            <span className={styles.connected}>
              <CalendarBlank />
              Google Calendar connected
            </span>
            <button type="button" className={styles.signOut} onClick={disconnect}>
              Disconnect
            </button>
          </div>
          {connection.email && <p className={styles.hint}>Reading {connection.email}. Rattle never changes your calendar.</p>}
        </>
      ) : connection && !connection.configured ? (
        <>
          <button type="button" className={cx(ui.ghostButton, styles.wide)} disabled>
            <CalendarBlank />
            Connect Google Calendar
          </button>
          <p className={styles.hint}>Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in api/.env.</p>
        </>
      ) : (
        <>
          <a className={cx(ui.ghostButton, styles.wide, !connection && styles.disabledLink)} href={CALENDAR_CONNECT_URL}>
            <CalendarBlank />
            {connection?.status === 'expired' ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}
          </a>
          <p className={styles.hint}>
            {connection?.status === 'expired'
              ? 'Google stopped accepting Rattle’s access. Reconnect to see your schedule again.'
              : 'See today’s schedule above your list. Read-only.'}
          </p>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
