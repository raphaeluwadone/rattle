import { Copy, GitPullRequest } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { mergewatch, type MergewatchStatus } from '../data/mergewatch'
import { cx } from '../lib/cx'
import styles from './SettingsModal.module.css'
import ui from './ui.module.css'

interface Props {
  /** Called after disconnecting, so the PR list can refresh. */
  onChange: () => void
}

/** Mounted only while Settings is open, so a freshly issued token disappears when it closes. */
export function MergewatchSettings({ onChange }: Props) {
  const [status, setStatus] = useState<MergewatchStatus | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    mergewatch
      .status()
      .then(setStatus)
      .catch(() => setError("Couldn't check the Mergewatch connection."))
  }, [])

  const run = (action: () => Promise<void>) => {
    setError(null)
    action().catch(() => setError('That didn’t work. Try again.'))
  }
  const connect = () =>
    run(async () => {
      setToken(await mergewatch.issueToken())
      setCopied(false)
      setStatus({ connected: true, lastPushAt: null })
    })
  const disconnect = () =>
    run(async () => {
      await mergewatch.disconnect()
      setToken(null)
      setStatus({ connected: false, lastPushAt: null })
      onChange()
    })
  const copy = () =>
    void navigator.clipboard.writeText(token!).then(
      () => setCopied(true),
      () => setError('Copy failed. Select the token and copy it by hand.'),
    )

  return (
    <div className={styles.integration}>
      {token ? (
        <>
          <label htmlFor="mergewatch-token" className={styles.fieldLabel}>
            Paste this into Mergewatch → Settings → Rattle. It won’t be shown again.
          </label>
          <div className={styles.tokenRow}>
            <input id="mergewatch-token" className={styles.token} value={token} readOnly onFocus={(e) => e.target.select()} />
            <button type="button" className={cx(ui.ghostButton, styles.copy)} onClick={copy}>
              <Copy />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </>
      ) : status?.connected ? (
        <>
          <div className={styles.toggleRow}>
            <span className={styles.connected}>
              <GitPullRequest />
              Mergewatch connected
            </span>
            <button type="button" className={styles.signOut} onClick={disconnect}>
              Disconnect
            </button>
          </div>
          <p className={styles.hint}>
            {status.lastPushAt
              ? `Last update ${new Date(status.lastPushAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`
              : 'Waiting for Mergewatch to send its first update.'}{' '}
            <button type="button" className={styles.inlineLink} onClick={connect}>
              New token
            </button>
          </p>
        </>
      ) : (
        <>
          <button type="button" className={cx(ui.ghostButton, styles.wide)} onClick={connect} disabled={!status}>
            <GitPullRequest />
            Connect Mergewatch
          </button>
          <p className={styles.hint}>Pull requests that need you show up at the top of your list.</p>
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
