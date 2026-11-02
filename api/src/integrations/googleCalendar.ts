import { createHash, timingSafeEqual } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireUser } from '../auth/routes.ts'
import { generateToken } from '../auth/crypto.ts'
import { readSessionCookie, validateSession } from '../auth/sessions.ts'
import type { AppEnv, Deps } from '../types.ts'

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
const STATE_COOKIE = 'rattle_gcal'
const STATE_PATH = '/api/integrations/google-calendar'
const MAX_DAYS = 14
const CACHE_MS = 2 * 60_000
const TIMEOUT_MS = 10_000

/** Error codes the web app turns into copy. */
export type CalendarErrorCode = 'cancelled' | 'expired' | 'missing_scope' | 'failed' | 'not_configured'

export class CalendarAuthError extends Error {}

export interface AgendaEvent {
  id: string
  title: string
  /** ISO instant, or `YYYY-MM-DD` for all-day events. */
  start: string
  end: string
  allDay: boolean
  location: string | null
  url: string | null
  meetUrl: string | null
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  scope: z.string().default(''),
})

const when = z.object({ dateTime: z.string().optional(), date: z.string().optional() })
const eventsResponse = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        status: z.string().optional(),
        summary: z.string().optional(),
        start: when,
        end: when,
        location: z.string().optional(),
        htmlLink: z.string().optional(),
        hangoutLink: z.string().optional(),
        eventType: z.string().optional(),
        attendees: z.array(z.object({ self: z.boolean().optional(), responseStatus: z.string().optional() })).optional(),
      }),
    )
    .default([]),
})

const httpsOrNull = (url: string | undefined) => (url && /^https:\/\//.test(url) ? url : null)

/** Turns Google's event list into agenda rows: no cancelled, declined or working-location entries. */
export function toAgenda(items: z.infer<typeof eventsResponse>['items']): AgendaEvent[] {
  return items
    .filter((e) => e.status !== 'cancelled' && e.eventType !== 'workingLocation')
    .filter((e) => !e.attendees?.some((a) => a.self && a.responseStatus === 'declined'))
    .flatMap((e) => {
      const start = e.start.dateTime ?? e.start.date
      const end = e.end.dateTime ?? e.end.date
      if (!start || !end) return []
      // People often paste a call link into the location instead of adding Google Meet.
      const locationIsLink = !!e.location && /^https:\/\/\S+$/.test(e.location.trim())
      return [
        {
          id: e.id,
          title: e.summary?.trim() || '(No title)',
          start,
          end,
          allDay: !e.start.dateTime,
          location: locationIsLink ? null : (e.location ?? null),
          url: httpsOrNull(e.htmlLink),
          meetUrl: httpsOrNull(e.hangoutLink) ?? (locationIsLink ? e.location!.trim() : null),
        },
      ]
    })
}

const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')
const sameString = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const agendaQuery = z.object({
  from: z.iso.datetime({ offset: true }),
  days: z.coerce.number().int().min(1).max(MAX_DAYS).default(7),
  tz: z.string().max(64).regex(/^[A-Za-z0-9_+\-/]+$/).optional(),
})

export function googleCalendarRoutes(deps: Deps) {
  const { sql, secrets, webOrigin, secureCookies, oauth } = deps
  const redirectUri = `${webOrigin}${STATE_PATH}/callback`
  const back = (c: Context, result: 'connected' | CalendarErrorCode) =>
    c.redirect(`${webOrigin}/?calendar=${result}`)

  const accessTokens = new Map<string, { token: string; expiresAt: number }>()
  const agendaCache = new Map<string, { at: number; events: AgendaEvent[] }>()

  const google = (url: string, init: RequestInit) => deps.fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })

  const exchange = async (params: Record<string, string>) => {
    const creds = oauth.credentials('google')
    if (!creds) throw new Error('Google is not configured')
    const res = await google('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: creds.clientId, client_secret: creds.clientSecret, ...params }),
    })
    // 400 is invalid_grant: the refresh token was revoked or has expired.
    if (res.status === 400 || res.status === 401) throw new CalendarAuthError(`Google token endpoint returned ${res.status}`)
    if (!res.ok) throw new Error(`Google token endpoint returned ${res.status}`)
    return tokenResponse.parse(await res.json())
  }

  const accessToken = async (userId: string): Promise<string> => {
    const cached = accessTokens.get(userId)
    if (cached && cached.expiresAt > Date.now()) return cached.token
    const [row] = await sql<{ refresh_token_enc: string | null; status: string }[]>`
      SELECT refresh_token_enc, status FROM integrations WHERE user_id = ${userId} AND provider = 'google_calendar'`
    if (!row?.refresh_token_enc || row.status !== 'connected') throw new CalendarAuthError('Calendar not connected')
    try {
      const tokens = await exchange({ grant_type: 'refresh_token', refresh_token: secrets.open(row.refresh_token_enc) })
      accessTokens.set(userId, { token: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in - 60) * 1000 })
      return tokens.access_token
    } catch (err) {
      if (err instanceof CalendarAuthError) {
        await sql`UPDATE integrations SET status = 'expired' WHERE user_id = ${userId} AND provider = 'google_calendar'`
      }
      throw err
    }
  }

  return (
    new Hono<AppEnv>()
      // A top-level navigation from Settings, so failures redirect back instead of returning JSON.
      .get('/connect', async (c) => {
        const token = readSessionCookie(c)
        const session = token ? await validateSession(sql, token) : null
        if (!session) return back(c, 'failed')
        const creds = oauth.credentials('google')
        if (!creds) return back(c, 'not_configured')
        const state = generateToken()
        const verifier = generateToken()
        setCookie(c, STATE_COOKIE, `${state}.${verifier}`, {
          httpOnly: true,
          sameSite: 'Lax',
          secure: secureCookies,
          path: STATE_PATH,
          maxAge: 600,
        })
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
        url.search = new URLSearchParams({
          client_id: creds.clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: `openid email ${CALENDAR_SCOPE}`,
          // offline + consent so Google returns a refresh token every time, not just the first.
          access_type: 'offline',
          prompt: 'consent',
          include_granted_scopes: 'true',
          login_hint: session.user.email,
          state,
          code_challenge: s256(verifier),
          code_challenge_method: 'S256',
        }).toString()
        return c.redirect(url.toString())
      })

      .get('/callback', async (c) => {
        const cookie = getCookie(c, STATE_COOKIE)
        deleteCookie(c, STATE_COOKIE, { path: STATE_PATH })
        const token = readSessionCookie(c)
        const session = token ? await validateSession(sql, token) : null
        if (!session) return back(c, 'failed')

        const { code, state, error, scope } = c.req.query()
        if (error) return back(c, error === 'access_denied' ? 'cancelled' : 'failed')
        const [expected, verifier] = cookie?.split('.') ?? []
        if (!code || !state || !expected || !verifier || !sameString(state, expected)) return back(c, 'expired')
        // Google lets people untick individual scopes on the consent screen.
        if (scope && !scope.split(' ').includes(CALENDAR_SCOPE)) return back(c, 'missing_scope')

        let tokens: z.infer<typeof tokenResponse>
        let email: string | null = null
        try {
          tokens = await exchange({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri })
          if (!tokens.refresh_token) throw new Error('Google returned no refresh token')
          if (tokens.scope && !tokens.scope.split(' ').includes(CALENDAR_SCOPE)) return back(c, 'missing_scope')
          const info = await google('https://openidconnect.googleapis.com/v1/userinfo', {
            headers: { authorization: `Bearer ${tokens.access_token}` },
          })
          if (info.ok) email = z.object({ email: z.string() }).parse(await info.json()).email
        } catch (err) {
          console.error('Google Calendar connect failed', err)
          return back(c, 'failed')
        }

        const userId = session.user.id
        await sql`
          INSERT INTO integrations (user_id, provider, refresh_token_enc, account_email, status)
          VALUES (${userId}, 'google_calendar', ${secrets.seal(tokens.refresh_token)}, ${email}, 'connected')
          ON CONFLICT (user_id, provider) DO UPDATE SET
            refresh_token_enc = EXCLUDED.refresh_token_enc, account_email = EXCLUDED.account_email, status = 'connected'`
        accessTokens.set(userId, { token: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in - 60) * 1000 })
        for (const key of agendaCache.keys()) if (key.startsWith(`${userId}|`)) agendaCache.delete(key)
        return back(c, 'connected')
      })

      .use(requireUser(deps))

      .get('/', async (c) => {
        const [row] = await sql<{ account_email: string | null; status: 'connected' | 'expired' }[]>`
          SELECT account_email, status FROM integrations WHERE user_id = ${c.get('user').id} AND provider = 'google_calendar'`
        return c.json({
          configured: !!oauth.credentials('google'),
          status: row?.status ?? 'not_connected',
          email: row?.account_email ?? null,
        })
      })

      .delete('/', async (c) => {
        const userId = c.get('user').id
        const [row] = await sql<{ refresh_token_enc: string | null }[]>`
          DELETE FROM integrations WHERE user_id = ${userId} AND provider = 'google_calendar' RETURNING refresh_token_enc`
        accessTokens.delete(userId)
        for (const key of agendaCache.keys()) if (key.startsWith(`${userId}|`)) agendaCache.delete(key)
        // Best effort: also withdraw Rattle's access on Google's side.
        if (row?.refresh_token_enc) {
          await google(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(secrets.open(row.refresh_token_enc))}`, {
            method: 'POST',
          }).catch(() => {})
        }
        return c.body(null, 204)
      })

      .get('/agenda', async (c) => {
        const query = agendaQuery.safeParse(c.req.query())
        if (!query.success) throw new HTTPException(400, { message: 'Expected from (ISO time), days and tz' })
        const { from, days, tz } = query.data
        const userId = c.get('user').id
        const key = `${userId}|${from}|${days}|${tz ?? ''}`
        const hit = agendaCache.get(key)
        if (hit && Date.now() - hit.at < CACHE_MS) return c.json({ events: hit.events })

        let token: string
        try {
          token = await accessToken(userId)
        } catch (err) {
          if (err instanceof CalendarAuthError) throw new HTTPException(409, { message: 'Calendar needs reconnecting' })
          throw err
        }
        const start = new Date(from)
        const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
        url.search = new URLSearchParams({
          timeMin: start.toISOString(),
          timeMax: new Date(start.getTime() + days * 86_400_000).toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250',
          ...(tz ? { timeZone: tz } : {}),
        }).toString()
        const res = await google(url.toString(), { headers: { authorization: `Bearer ${token}` } })
        if (res.status === 401) accessTokens.delete(userId)
        if (!res.ok) {
          // Google explains itself in the body, e.g. the Calendar API not being enabled for the project.
          const detail = await res.json().then((b) => (b as { error?: { message?: string } }).error?.message, () => undefined)
          console.error(`Google Calendar events returned ${res.status}: ${detail ?? 'no details'}`)
          throw new HTTPException(502, { message: "Couldn't load your calendar" })
        }
        const events = toAgenda(eventsResponse.parse(await res.json()).items)
        agendaCache.set(key, { at: Date.now(), events })
        return c.json({ events })
      })
  )
}
