import { timingSafeEqual } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { clientIp, parseJson } from '../lib/http.ts'
import { createRateLimiter } from '../lib/rateLimit.ts'
import type { AppEnv, Deps } from '../types.ts'
import { generateToken } from './crypto.ts'
import { PROVIDER_NAMES, type ProviderName } from './oauth.ts'
import { createSession, setSessionCookie } from './sessions.ts'
import { claimVerifiedEmail, type UserRow } from './users.ts'

const STATE_COOKIE = 'rattle_oauth'
const STATE_COOKIE_PATH = '/api/auth/oauth'

/** Error codes the web app turns into copy; nothing provider-supplied is reflected back. */
export type OAuthErrorCode = 'cancelled' | 'expired' | 'unverified_email' | 'failed' | 'rate_limited'

const providerName = z.enum(PROVIDER_NAMES)
const sameString = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function oauthRoutes(deps: Deps) {
  const { sql, webOrigin, secureCookies, oauth, oauthSetup } = deps
  const perIp = createRateLimiter({ limit: 30, windowMs: 15 * 60_000 })

  const redirectUri = (name: ProviderName) => `${webOrigin}/api/auth/oauth/${name}/callback`
  const fail = (c: Context, code: OAuthErrorCode) => c.redirect(`${webOrigin}/?auth_error=${code}`)
  const provider = (raw: string) => {
    const name = providerName.safeParse(raw)
    const client = name.success ? oauth.get(name.data) : undefined
    return client ? { name: name.data!, client } : null
  }
  const credential = z.string().trim().min(1).max(512).regex(/^\S+$/, 'must not contain spaces')

  return new Hono<AppEnv>()
    // Development only. The API binds to 127.0.0.1, so only this machine can reach it.
    .post('/:provider/setup', async (c) => {
      const name = providerName.safeParse(c.req.param('provider'))
      if (!oauthSetup || !name.success) return c.json({ error: 'Not found' }, 404)
      if (!perIp(`oauth-setup:${clientIp(c)}`)) return c.json({ error: 'Too many attempts' }, 429)
      const body = await parseJson(c, z.object({ clientId: credential, clientSecret: credential }))
      oauth.configure(name.data, body)
      return c.body(null, 204)
    })

    .get('/:provider/start', (c) => {
      const p = provider(c.req.param('provider'))
      if (!p) return c.json({ error: 'Unknown sign-in provider' }, 404)
      if (!perIp(`oauth:${clientIp(c)}`)) return fail(c, 'rate_limited')
      const state = generateToken()
      const codeVerifier = generateToken()
      // Lax so the cookie comes back on the provider's top-level redirect to our callback.
      setCookie(c, STATE_COOKIE, `${p.name}.${state}.${codeVerifier}`, {
        httpOnly: true,
        sameSite: 'Lax',
        secure: secureCookies,
        path: STATE_COOKIE_PATH,
        maxAge: 600,
      })
      return c.redirect(p.client.authorizeUrl({ state, codeVerifier, redirectUri: redirectUri(p.name) }))
    })

    .get('/:provider/callback', async (c) => {
      const p = provider(c.req.param('provider'))
      if (!p) return c.json({ error: 'Unknown sign-in provider' }, 404)
      const cookie = getCookie(c, STATE_COOKIE)
      deleteCookie(c, STATE_COOKIE, { path: STATE_COOKIE_PATH })

      const { code, state, error } = c.req.query()
      if (error) return fail(c, error === 'access_denied' ? 'cancelled' : 'failed')
      const [cookieProvider, expectedState, codeVerifier] = cookie?.split('.') ?? []
      if (!code || !state || !codeVerifier || cookieProvider !== p.name || !sameString(state, expectedState)) {
        return fail(c, 'expired')
      }

      let profile
      try {
        const accessToken = await p.client.exchange({ code, codeVerifier, redirectUri: redirectUri(p.name) })
        profile = await p.client.profile(accessToken)
      } catch (err) {
        console.error(`${p.name} sign-in failed`, err)
        return fail(c, 'failed')
      }

      let [user] = await sql<UserRow[]>`
        SELECT u.id, u.email, u.email_verified_at, u.password_hash
        FROM oauth_accounts a JOIN users u ON u.id = a.user_id
        WHERE a.provider = ${p.name} AND a.provider_user_id = ${profile.id}`
      if (!user) {
        if (!profile.emailVerified) return fail(c, 'unverified_email')
        user = await claimVerifiedEmail(sql, profile.email.trim().toLowerCase())
        await sql`
          INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (${p.name}, ${profile.id}, ${user.id})
          ON CONFLICT DO NOTHING`
      }

      const session = await createSession(sql, user.id)
      setSessionCookie(c, session.token, session.expiresAt, secureCookies)
      return c.redirect(`${webOrigin}/`)
    })
}
