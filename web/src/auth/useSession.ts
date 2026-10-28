import { useCallback, useEffect, useState } from 'react'
import { api, setUnauthorizedHandler } from '../data/api'

export interface User {
  id: string
  email: string
  emailVerified: boolean
  hasPassword: boolean
}

type SessionState = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: User }

export function useSession() {
  const [state, setState] = useState<SessionState>({ status: 'loading' })

  useEffect(() => {
    api<{ user: User }>('/auth/me')
      .then(({ user }) => setState({ status: 'signedIn', user }))
      .catch(() => setState({ status: 'signedOut' }))
    setUnauthorizedHandler(() => setState({ status: 'signedOut' }))
    return () => setUnauthorizedHandler(null)
  }, [])

  const signedIn = useCallback(({ user }: { user: User }) => setState({ status: 'signedIn', user }), [])

  const actions = {
    login: (email: string, password: string) =>
      api<{ user: User }>('/auth/login', { method: 'POST', body: { email, password } }).then(signedIn),
    signup: (email: string, password: string) =>
      api<{ user: User }>('/auth/signup', { method: 'POST', body: { email, password } }).then(signedIn),
    sendMagicLink: (email: string) => api('/auth/magic-link', { method: 'POST', body: { email } }),
    verifyMagicLink: (token: string) =>
      api<{ user: User }>('/auth/magic-link/verify', { method: 'POST', body: { token } }).then(signedIn),
    logout: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => {})
      setState({ status: 'signedOut' })
    },
  }

  return { ...state, ...actions }
}

export type Session = ReturnType<typeof useSession>
