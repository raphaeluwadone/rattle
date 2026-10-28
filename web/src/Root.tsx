import { useCallback, useState } from 'react'
import App from './App'
import { AuthScreen } from './auth/AuthScreen'
import { oauthErrorMessage } from './auth/oauthErrors'
import { useSession } from './auth/useSession'
import { VerifyScreen } from './auth/VerifyScreen'
import { apiTaskRepository } from './data/taskRepository'

const readVerifyToken = () =>
  window.location.pathname === '/auth/verify' ? new URLSearchParams(window.location.search).get('token') : null

function takeOAuthError() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('auth_error')
  if (code) window.history.replaceState(null, '', window.location.pathname)
  return oauthErrorMessage(code)
}

export function Root() {
  const session = useSession()
  const [verifyToken, setVerifyToken] = useState(readVerifyToken)
  const [oauthError] = useState(takeOAuthError)

  const leaveVerify = useCallback(() => {
    window.history.replaceState(null, '', '/')
    setVerifyToken(null)
  }, [])

  if (verifyToken) return <VerifyScreen token={verifyToken} session={session} onDone={leaveVerify} />
  if (session.status === 'loading') return null
  if (session.status === 'signedOut') return <AuthScreen session={session} initialError={oauthError} />
  // Keyed by user so switching accounts starts from clean state.
  return <App key={session.user.id} repo={apiTaskRepository} email={session.user.email} onSignOut={session.logout} />
}
