import { Microphone, PaperPlaneRight } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Message } from '../lib/types'
import styles from './ChatPane.module.css'
import { cx } from '../lib/cx'
import { Squiggle } from './ui'
import ui from './ui.module.css'

interface Props {
  messages: Message[]
  listening: boolean
  interim: string
  speechSupported: boolean
  onMicPress: () => void
  onMicRelease: () => void
  onMicToggle: () => void
  onSend: (text: string) => void
}

export function ChatPane({
  messages,
  listening,
  interim,
  speechSupported,
  onMicPress,
  onMicRelease,
  onMicToggle,
  onSend,
}: Props) {
  const [value, setValue] = useState('')
  const [rippleKey, setRippleKey] = useState(0)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const log = logRef.current
    log?.scrollTo({ top: log.scrollHeight, behavior: 'smooth' })
  }, [messages.length, listening, interim])

  const send = () => {
    const text = value.trim()
    if (!text) return
    setValue('')
    onSend(text)
  }

  const pressMic = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setRippleKey((k) => k + 1)
    onMicPress()
  }

  return (
    <section className={styles.pane} aria-label="Talk to Rattle">
      <div className={cx(ui.sectionLabel, styles.label)}>Talk to Rattle</div>

      <div ref={logRef} className={styles.log} role="log" aria-live="polite">
        {messages.length === 0 && !listening && (
          <div className={styles.empty}>
            <Squiggle width={64} color="var(--border-hover)" />
            <div>Say something. Anything. I'm listening.</div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cx(styles.line, m.role === 'user' && styles.lineUser)}>
            <div className={cx(styles.bubble, m.role === 'user' ? styles.user : styles.assistant)}>{m.text}</div>
          </div>
        ))}
        {listening && (
          <div className={cx(styles.line, styles.lineUser)}>
            <div className={cx(styles.bubble, styles.user, styles.interim)}>
              {interim || 'Listening…'}
              <span className={styles.cursor} />
            </div>
          </div>
        )}
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          aria-label={listening ? 'Send what I said' : 'Start listening'}
          title={listening ? 'Tap to send, or pause for a few seconds' : 'Hold to talk (or hold Space), or tap to start'}
          aria-pressed={listening}
          data-push-to-talk
          className={cx(styles.mic, listening && styles.micOn)}
          onPointerDown={pressMic}
          onPointerUp={onMicRelease}
          onPointerCancel={onMicRelease}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            onMicToggle()
          }}
        >
          {rippleKey > 0 && <span key={rippleKey} className={styles.ripple} />}
          <Microphone size={20} weight={listening ? 'fill' : 'regular'} />
        </button>
        <input
          className={styles.input}
          placeholder={speechSupported ? 'Or type here…' : "Type here, voice isn't available in this browser"}
          aria-label="Message Rattle"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        {listening && (
          <span className={styles.status}>
            <span className={styles.dot} />
            Listening
          </span>
        )}
        <button type="button" aria-label="Send" className={styles.send} onClick={send}>
          <PaperPlaneRight size={18} />
        </button>
      </div>
    </section>
  )
}
