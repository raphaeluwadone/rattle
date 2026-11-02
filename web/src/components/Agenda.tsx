import { CalendarBlank, CaretDown, VideoCamera } from '@phosphor-icons/react'
import { useState } from 'react'
import { CALENDAR_CONNECT_URL, type CalendarStatus } from '../data/calendar'
import { eventPhase, groupAgenda, timeRange, type AgendaEvent } from '../lib/agenda'
import { cx } from '../lib/cx'
import styles from './Agenda.module.css'
import ui from './ui.module.css'

interface Props {
  status: CalendarStatus | null
  events: AgendaEvent[]
  now: Date
}

/** Read-only view of the user's Google Calendar: today, with the coming days folded away. */
export function Agenda({ status, events, now }: Props) {
  const [showLater, setShowLater] = useState(false)

  if (status === 'expired') {
    return (
      <p className={styles.notice}>
        <CalendarBlank />
        Google Calendar stopped answering.{' '}
        <a href={CALENDAR_CONNECT_URL} className={styles.reconnect}>
          Reconnect
        </a>
      </p>
    )
  }
  if (status !== 'connected') return null

  const [today, ...later] = groupAgenda(events, now)
  const laterCount = later.reduce((n, d) => n + d.events.length, 0)

  return (
    <section className={styles.agenda} aria-label="Calendar">
      <div className={cx(ui.sectionLabel, styles.label)}>
        Today on your calendar · {today.events.length}
      </div>
      {today.events.length === 0 ? (
        <p className={styles.empty}>Nothing on your calendar today.</p>
      ) : (
        <ul className={styles.list}>
          {today.events.map((e) => (
            <EventRow key={e.id} event={e} phase={eventPhase(e, now)} />
          ))}
        </ul>
      )}

      {laterCount > 0 && (
        <>
          <button type="button" className={styles.toggle} aria-expanded={showLater} onClick={() => setShowLater((v) => !v)}>
            <CaretDown className={cx(styles.caret, showLater && styles.caretOpen)} />
            {showLater ? 'Hide the rest of the week' : `${laterCount} more this week`}
          </button>
          {showLater &&
            later.map((day) => (
              <div key={day.key} className={styles.day}>
                <div className={styles.dayLabel}>{day.label}</div>
                <ul className={styles.list}>
                  {day.events.map((e) => (
                    <EventRow key={e.id} event={e} phase="upcoming" />
                  ))}
                </ul>
              </div>
            ))}
        </>
      )}
    </section>
  )
}

function EventRow({ event, phase }: { event: AgendaEvent; phase: ReturnType<typeof eventPhase> }) {
  const title = event.url ? (
    <a href={event.url} target="_blank" rel="noreferrer noopener" className={styles.title}>
      {event.title}
    </a>
  ) : (
    <span className={styles.title}>{event.title}</span>
  )
  return (
    <li className={cx(styles.event, phase === 'past' && styles.past, phase === 'now' && styles.now)}>
      <span className={styles.time}>{phase === 'now' ? 'Now' : timeRange(event)}</span>
      <span className={styles.main}>
        {title}
        {event.location && <span className={styles.location}>{event.location}</span>}
      </span>
      {event.meetUrl && phase !== 'past' && (
        <a href={event.meetUrl} target="_blank" rel="noreferrer noopener" className={styles.join}>
          <VideoCamera />
          Join
        </a>
      )}
    </li>
  )
}
