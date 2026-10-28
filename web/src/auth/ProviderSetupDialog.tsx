import { useEffect, useRef, useState, type FormEvent } from 'react'
import dialogStyles from '../components/SettingsModal.module.css'
import ui from '../components/ui.module.css'
import { api } from '../data/api'
import { cx } from '../lib/cx'
import styles from './AuthScreen.module.css'

const NAMES = { google: 'Google', atlassian: 'Atlassian' } as const
export type ProviderName = keyof typeof NAMES

/** Development only: collects OAuth client credentials the first time a provider is used. */
export function ProviderSetupDialog({ provider, onClose }: { provider: ProviderName | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (provider && !dialog.open) dialog.showModal()
    if (!provider && dialog.open) dialog.close()
  }, [provider])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!provider) return
    setBusy(true)
    setError(null)
    try {
      await api(`/auth/oauth/${provider}/setup`, { method: 'POST', body: { clientId, clientSecret } })
      window.location.assign(`/api/auth/oauth/${provider}/start`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setBusy(false)
    }
  }

  const name = provider ? NAMES[provider] : ''
  const redirectUri = provider ? `${window.location.origin}/api/auth/oauth/${provider}/callback` : ''

  return (
    <dialog ref={ref} className={dialogStyles.dialog} aria-labelledby="provider-setup-title" onClose={onClose}>
      <form className={cx(dialogStyles.panel, styles.form)} onSubmit={submit}>
        <h2 id="provider-setup-title" className={dialogStyles.title}>
          Set up {name} sign-in
        </h2>
        <p className={styles.copy}>
          Paste the client ID and secret from your {name} OAuth app. The callback URL registered there must be:
        </p>
        <code className={styles.code}>{redirectUri}</code>

        <label className={styles.field}>
          <span className={styles.label}>Client ID</span>
          <input className={ui.field} required autoComplete="off" spellCheck={false} value={clientId} onChange={(e) => setClientId(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Client secret</span>
          <input
            className={ui.field}
            type="password"
            required
            autoComplete="off"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </label>
        <p className={styles.hint}>Development only. Kept in the API's memory until it restarts; never written to disk.</p>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.dialogActions}>
          <button type="button" className={cx(ui.ghostButton, styles.dialogButton)} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={cx(ui.accentButton, styles.dialogButton)} disabled={busy}>
            {busy ? 'One sec…' : `Save and continue`}
          </button>
        </div>
      </form>
    </dialog>
  )
}
