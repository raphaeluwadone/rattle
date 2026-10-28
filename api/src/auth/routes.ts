import { Hono, type MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { clientIp, parseJson } from '../lib/http.ts'
import { createRateLimiter } from '../lib/rateLimit.ts'
import type { AppEnv, Deps } from '../types.ts'
import { generateToken, hashPassword, sha256, verifyAgainstDummy, verifyPassword } from './crypto.ts'
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  readSessionCookie,
  setSessionCookie,
  validateSession,
  type SessionUser,
} from './sessions.ts'

const MAGIC_LINK_TTL_MS = 15 * 60_000
const MINUTE = 60_000

const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
const credentials = z.object({ email, password: z.string().min(8).max(128) })

interface UserRow {
  id: string
  email: string
  email_verified_at: Date | null
  password_hash: string | null
}

const toSessionUser = (u: UserRow): SessionUser => ({
  id: u.id,
  email: u.email,
  emailVerified: u.email_verified_at !== null,
  hasPassword: u.password_hash !== null,
})

export function requireUser({ sql, secureCookies }: Deps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = readSessionCookie(c)
    const session = token ? await validateSession(sql, token) : null
    if (!session) {
      if (token) clearSessionCookie(c)
      throw new HTTPException(401, { message: 'Not signed in' })
    }
    setSessionCookie(c, token!, session.expiresAt, secureCookies)
    c.set('user', session.user)
    await next()
  }
}

export function authRoutes(deps: Deps) {
  const { sql, mailer, webOrigin, secureCookies } = deps
  const perIp = createRateLimiter({ limit: 20, windowMs: 15 * MINUTE })
  const perEmail = createRateLimiter({ limit: 5, windowMs: 15 * MINUTE })

  const limit = (allowed: boolean) => {
    if (!allowed) throw new HTTPException(429, { message: 'Too many attempts. Try again in a few minutes.' })
  }

  const signIn = async (c: Parameters<MiddlewareHandler<AppEnv>>[0], user: UserRow) => {
    const { token, expiresAt } = await createSession(sql, user.id)
    setSessionCookie(c, token, expiresAt, secureCookies)
    return c.json({ user: toSessionUser(user) })
  }

  return new Hono<AppEnv>()
    .post('/signup', async (c) => {
      limit(perIp(`signup:${clientIp(c)}`))
      const body = await parseJson(c, credentials)
      const passwordHash = await hashPassword(body.password)
      // A taken email is never claimed here, otherwise anyone could set a password on a magic-link account.
      const [user] = await sql<UserRow[]>`
        INSERT INTO users (email, password_hash) VALUES (${body.email}, ${passwordHash})
        ON CONFLICT (email) DO NOTHING
        RETURNING id, email, email_verified_at, password_hash`
      if (!user) throw new HTTPException(409, { message: 'An account with that email already exists. Try signing in.' })
      return signIn(c, user)
    })

    .post('/login', async (c) => {
      limit(perIp(`login:${clientIp(c)}`))
      const body = await parseJson(c, credentials)
      limit(perEmail(`login:${body.email}`))
      const [user] = await sql<UserRow[]>`
        SELECT id, email, email_verified_at, password_hash FROM users WHERE email = ${body.email}`
      const ok = user?.password_hash ? await verifyPassword(body.password, user.password_hash) : await verifyAgainstDummy(body.password)
      if (!ok || !user) throw new HTTPException(401, { message: 'Email or password is incorrect.' })
      return signIn(c, user)
    })

    .post('/magic-link', async (c) => {
      limit(perIp(`magic:${clientIp(c)}`))
      const body = await parseJson(c, z.object({ email }))
      limit(perEmail(`magic:${body.email}`))
      const token = generateToken()
      await sql`DELETE FROM magic_link_tokens WHERE email = ${body.email} OR expires_at < now()`
      await sql`
        INSERT INTO magic_link_tokens (id, email, expires_at)
        VALUES (${sha256(token)}, ${body.email}, ${new Date(Date.now() + MAGIC_LINK_TTL_MS)})`
      await mailer.sendMagicLink(body.email, `${webOrigin}/auth/verify?token=${encodeURIComponent(token)}`)
      // Same response whether or not the account exists.
      return c.body(null, 204)
    })

    // POST rather than GET so link scanners in mail clients can't spend the token.
    .post('/magic-link/verify', async (c) => {
      limit(perIp(`verify:${clientIp(c)}`))
      const body = await parseJson(c, z.object({ token: z.string().min(20).max(200) }))
      const [row] = await sql<{ email: string; expires_at: Date }[]>`
        DELETE FROM magic_link_tokens WHERE id = ${sha256(body.token)} RETURNING email, expires_at`
      if (!row || row.expires_at.getTime() <= Date.now()) {
        throw new HTTPException(400, { message: 'This link is invalid or has expired. Request a new one.' })
      }
      const [user] = await sql<UserRow[]>`
        INSERT INTO users (email, email_verified_at) VALUES (${row.email}, now())
        ON CONFLICT (email) DO UPDATE SET email_verified_at = COALESCE(users.email_verified_at, now())
        RETURNING id, email, email_verified_at, password_hash`
      return signIn(c, user)
    })

    .post('/logout', async (c) => {
      const token = readSessionCookie(c)
      if (token) await deleteSession(sql, token)
      clearSessionCookie(c)
      return c.body(null, 204)
    })

    .get('/me', requireUser(deps), (c) => c.json({ user: c.get('user') }))
}
