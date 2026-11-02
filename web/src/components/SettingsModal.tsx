import { Kanban, Play, Trash } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'
import styles from './SettingsModal.module.css'
import { cx } from '../lib/cx'
import { GoogleCalendarSettings } from './GoogleCalendarSettings'
import { MergewatchSettings } from './MergewatchSettings'
import { Select, Switch } from './ui'
import ui from './ui.module.css'

interface Props {
  open: boolean
  onClose: () => void
  voiceReplies: boolean
  onVoiceRepliesChange: (v: boolean) => void
  voices: SpeechSynthesisVoice[]
  voiceURI: string
  onVoiceChange: (uri: string) => void
  onPreviewVoice: () => void
  nudges: boolean
  onNudgesChange: (v: boolean) => void
  onClearAll: () => void
  onIntegrationsChange: () => void
  email: string
  onSignOut: () => void
}

export function SettingsModal(props: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (props.open && !dialog.open) dialog.showModal()
    if (!props.open && dialog.open) dialog.close()
  }, [props.open])

  const selectedVoice = props.voices.some((v) => v.voiceURI === props.voiceURI) ? props.voiceURI : props.voices[0]?.voiceURI

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="settings-title"
      onClose={props.onClose}
      onClick={(e) => e.target === e.currentTarget && props.onClose()}
    >
      <div className={styles.panel}>
        <h2 id="settings-title" className={styles.title}>
          Settings
        </h2>

        <div className={styles.stack}>
          <div className={styles.toggleRow}>
            Speak replies out loud
            <Switch checked={props.voiceReplies} onChange={props.onVoiceRepliesChange} label="Speak replies out loud" />
          </div>

          {props.voiceReplies && (
            <div>
              <label htmlFor="voice-select" className={styles.fieldLabel}>
                Voice
              </label>
              {props.voices.length > 0 ? (
                <Select id="voice-select" className={styles.voiceSelect} value={selectedVoice} onChange={(e) => props.onVoiceChange(e.target.value)}>
                  {props.voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <p className={styles.hint}>No English voices available in this browser.</p>
              )}
              <button type="button" className={cx(ui.ghostButton, styles.preview)} onClick={props.onPreviewVoice}>
                <Play />
                Preview
              </button>
            </div>
          )}

          <div className={styles.toggleRow}>
            Greet me &amp; nudge about overdue tasks
            <Switch checked={props.nudges} onChange={props.onNudgesChange} label="Greet me and nudge about overdue tasks" />
          </div>

          <div className={styles.integrations}>
            <div className={cx(ui.sectionLabel, styles.integrationsLabel)}>Integrations</div>
            {props.open && <MergewatchSettings onChange={props.onIntegrationsChange} />}
            {props.open && <GoogleCalendarSettings onChange={props.onIntegrationsChange} />}
            <div className={styles.integration}>
              <button type="button" className={cx(ui.ghostButton, styles.wide)} disabled>
                <Kanban />
                Connect Jira board
              </button>
              <p className={styles.hint}>Coming soon.</p>
            </div>
          </div>

          <button type="button" className={cx(ui.ghostButton, styles.wide)} onClick={props.onClearAll}>
            <Trash />
            Clear all tasks
          </button>

          <div className={styles.account}>
            <span className={styles.accountEmail}>Signed in as {props.email}</span>
            <button type="button" className={styles.signOut} onClick={props.onSignOut}>
              Sign out
            </button>
          </div>
        </div>

        <div className={styles.actions}>
          <button type="button" className={cx(ui.accentButton, styles.done)} onClick={props.onClose} autoFocus>
            Done
          </button>
        </div>
      </div>
    </dialog>
  )
}
