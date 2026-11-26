import { GoogleLogo, Kanban } from '@phosphor-icons/react'
import { useEffect, useState, type FormEvent } from 'react'
import ui from '../components/ui.module.css'
import { LogoMark, Squiggle } from '../components/ui'
import { cx } from '../lib/cx'
import styles from './AuthScreen.module.css'
import { api } from '../data/api'
import { ProviderSetupDialog } from './ProviderSetupDialog'
import type { Session } from './useSession'

type Mode = 'signin' | 'signup' | 'link'

const PROVIDERS = {
  google: { label: 'Continue with Google', Icon: GoogleLogo },
  atlassian: { label: 'Continue with Atlassian', Icon: Kanban },
} as const
type Provider = keyof typeof PROVIDERS

const HEADINGS: Record<Mode, string> = {
  signin: 'Welcome back',
  signup: 'Make yourself at home',
  link: 'Skip the password',
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <div className={styles.brand}>
        <LogoMark />
        <div>
          <div className={styles.wordmark}>Rattle</div>
          <div className={styles.tagline}>Say it once. I'll remember.</div>
        </div>
      </div>
      <div className={styles.card}>{children}</div>
    </div>
  )
}

export function AuthScreen({ session, initialError = null }: { session: Session; initialError?: string | null }) {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(initialError)
  const [providers, setProviders] = useState<{ configured: Provider[]; setup: boolean; magicLink: boolean }>({
    configured: [],
    setup: false,
    magicLink: true,
  })
  const [settingUp, setSettingUp] = useState<Provider | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ providers: string[]; setup: boolean; magicLink?: boolean }>('/auth/providers')
      .then((r) =>
        setProviders({
          configured: r.providers.filter((p): p is Provider => p in PROVIDERS),
          setup: r.setup,
          magicLink: r.magicLink ?? true,
        }),
      )
      .catch(() => {})
  }, [])

  const shownProviders = providers.setup ? (Object.keys(PROVIDERS) as Provider[]) : providers.configured
  const startProvider = (name: Provider) => {
    // Full-page navigation: the provider's consent screen can't run inside fetch.
    if (providers.configured.includes(name)) window.location.assign(`/api/auth/oauth/${name}/start`)
    else setSettingUp(name)
  }
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null)

  const switchMode = (next: Mode) => {
    setMode(next)
    setError(null)
    setLinkSentTo(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (mode === 'link') {
        await session.sendMagicLink(email)
        setLinkSentTo(email.trim())
      } else if (mode === 'signup') {
        await session.signup(email, password)
      } else {
        await session.login(email, password)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  if (linkSentTo) {
    return (
      <AuthShell>
        <Squiggle animated />
        <h1 className={cx(styles.heading, styles.center)}>Check your inbox</h1>
        <p className={cx(styles.copy, styles.center)}>
          I sent a sign-in link to <strong>{linkSentTo}</strong>. It works once and expires in 15 minutes.
        </p>
        {import.meta.env.DEV && <p className={cx(styles.hint, styles.center)}>Running locally? The link is printed in the API terminal.</p>}
        <button type="button" className={cx(ui.ghostButton, styles.submit)} onClick={() => setLinkSentTo(null)}>
          Use a different email
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <h1 className={styles.heading}>{HEADINGS[mode]}</h1>

      {shownProviders.length > 0 && (
        <>
          <div className={styles.providers}>
            {shownProviders.map((name) => {
              const { label, Icon } = PROVIDERS[name]
              return (
                <button key={name} type="button" className={cx(ui.ghostButton, styles.provider)} onClick={() => startProvider(name)}>
                  <Icon size={17} />
                  {label}
                </button>
              )
            })}
          </div>
          <div className={styles.divider}>or</div>
          <ProviderSetupDialog provider={settingUp} onClose={() => setSettingUp(null)} />
        </>
      )}

      {providers.magicLink && (
        <div className={styles.tabs} role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            aria-selected={mode !== 'link'}
            className={cx(styles.tab, mode !== 'link' && styles.tabActive)}
            onClick={() => switchMode('signin')}
          >
            Password
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'link'}
            className={cx(styles.tab, mode === 'link' && styles.tabActive)}
            onClick={() => switchMode('link')}
          >
            Email me a link
          </button>
        </div>
      )}

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          <span className={styles.label}>Email</span>
          <input
            className={ui.field}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        {mode !== 'link' && (
          <label className={styles.field}>
            <span className={styles.label}>Password</span>
            <input
              className={ui.field}
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'signup' && <span className={styles.hint}>At least 8 characters.</span>}
          </label>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button type="submit" className={cx(ui.accentButton, styles.submit)} disabled={busy}>
          {busy ? 'One sec…' : mode === 'signup' ? 'Create account' : mode === 'link' ? 'Send link' : 'Sign in'}
        </button>
      </form>

      {mode !== 'link' && (
        <p className={styles.switch}>
          {mode === 'signin' ? 'New here? ' : 'Already have an account? '}
          <button type="button" className={styles.linkButton} onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      )}
    </AuthShell>
  )
}
