const OAUTH_ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled.',
  expired: 'That sign-in took too long or started somewhere else. Try again.',
  unverified_email: "That account's email isn't verified yet. Verify it there first, or sign in another way.",
  failed: "Couldn't finish signing in. Try again.",
  rate_limited: 'Too many attempts. Try again in a few minutes.',
}

export const oauthErrorMessage = (code: string | null) => (code ? (OAUTH_ERRORS[code] ?? OAUTH_ERRORS.failed) : null)
