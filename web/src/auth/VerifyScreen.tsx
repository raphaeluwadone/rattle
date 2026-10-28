import { useEffect, useRef, useState } from 'react'
import ui from '../components/ui.module.css'
import { Squiggle } from '../components/ui'
import { cx } from '../lib/cx'
import { AuthShell } from './AuthScreen'
import styles from './AuthScreen.module.css'
import type { Session } from './useSession'

export function VerifyScreen({ token, session, onDone }: { token: string; session: Session; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null)
  // Tokens are single-use, so StrictMode's second effect run must not spend it again.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    session
      .verifyMagicLink(token)
      .then(onDone)
      .catch((err: Error) => setError(err.message))
  }, [token, session, onDone])

  return (
    <AuthShell>
      <Squiggle animated />
      <h1 className={cx(styles.heading, styles.center)}>{error ? "That link didn't work" : 'Signing you in…'}</h1>
      {error && (
        <>
          <p className={cx(styles.copy, styles.center)}>{error}</p>
          <button type="button" className={cx(ui.accentButton, styles.submit)} onClick={onDone}>
            {session.status === 'signedIn' ? 'Go to my list' : 'Back to sign in'}
          </button>
        </>
      )}
    </AuthShell>
  )
}
