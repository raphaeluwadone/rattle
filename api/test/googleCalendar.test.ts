import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { createOAuthRegistry } from '../src/auth/oauth.ts'
import { CALENDAR_SCOPE, toAgenda } from '../src/integrations/googleCalendar.ts'
import { setupApp, WEB_ORIGIN } from './helpers.ts'

const { client, outbound, deps, sql } = setupApp()
const BASE = '/api/integrations/google-calendar'

let ada: ReturnType<typeof client>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const events = [
  { id: 'e1', summary: 'Standup', start: { dateTime: '2026-11-02T09:30:00Z' }, end: { dateTime: '2026-11-02T09:45:00Z' }, hangoutLink: 'https://meet.google.com/abc' },
  { id: 'e2', summary: 'Holiday', start: { date: '2026-11-03' }, end: { date: '2026-11-04' } },
  { id: 'e3', summary: 'Cancelled', status: 'cancelled', start: { dateTime: '2026-11-02T12:00:00Z' }, end: { dateTime: '2026-11-02T13:00:00Z' } },
]

/** Stands in for Google: token endpoint, userinfo and the events list. */
function fakeGoogle({ refreshStatus = 200, scope = `openid email ${CALENDAR_SCOPE}` } = {}) {
  outbound.respond = (url, init) => {
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const grant = new URLSearchParams(String(init.body)).get('grant_type')
      if (grant === 'refresh_token' && refreshStatus !== 200) return json({ error: 'invalid_grant' }, refreshStatus)
      return json({ access_token: `access-${grant}`, expires_in: 3600, refresh_token: 'refresh-1', scope })
    }
    if (url.startsWith('https://openidconnect.googleapis.com/')) return json({ email: 'ada.work@gmail.com' })
    if (url.startsWith('https://www.googleapis.com/calendar/')) return json({ items: events })
    return new Response(null, { status: 200 })
  }
}

async function connect(scope?: string) {
  const start = await ada.get(`${BASE}/connect`)
  expect(start.status).toBe(302)
  const auth = new URL(start.location!)
  const state = auth.searchParams.get('state')!
  return ada.get(`${BASE}/callback?code=good&state=${state}${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`)
}

beforeEach(async () => {
  ada = client()
  await ada.post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
})

describe('connecting Google Calendar', () => {
  it('asks Google for read-only calendar access with a refresh token', async () => {
    const res = await ada.get(`${BASE}/connect`)
    const url = new URL(res.location!)
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('scope')).toContain(CALENDAR_SCOPE)
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('login_hint')).toBe('ada@example.com')
    expect(url.searchParams.get('redirect_uri')).toBe(`${WEB_ORIGIN}${BASE}/callback`)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })

  it('stores the encrypted refresh token and reports the Google account', async () => {
    fakeGoogle()
    const res = await connect(`openid email ${CALENDAR_SCOPE}`)
    expect(res.location).toBe(`${WEB_ORIGIN}/?calendar=connected`)
    expect((await ada.get(BASE)).body).toEqual({ configured: true, status: 'connected', email: 'ada.work@gmail.com' })
    const [row] = await sql`SELECT refresh_token_enc FROM integrations WHERE provider = 'google_calendar'`
    expect(row.refresh_token_enc).not.toContain('refresh-1')
    expect(deps.secrets.open(row.refresh_token_enc)).toBe('refresh-1')
  })

  it('refuses a mismatched state, a missing calendar scope, and a signed-out browser', async () => {
    fakeGoogle()
    await ada.get(`${BASE}/connect`)
    expect((await ada.get(`${BASE}/callback?code=good&state=forged`)).location).toBe(`${WEB_ORIGIN}/?calendar=expired`)
    expect((await connect('openid email')).location).toBe(`${WEB_ORIGIN}/?calendar=missing_scope`)
    expect((await client().get(`${BASE}/connect`)).location).toBe(`${WEB_ORIGIN}/?calendar=failed`)
    expect((await ada.get(BASE)).body.status).toBe('not_connected')
  })

  it('says so when Google sign-in is not configured', async () => {
    const bare = createApp({ ...deps, oauth: createOAuthRegistry() })
    const res = await bare.request(`${BASE}/connect`, { headers: { cookie: [...ada.jar].map(([k, v]) => `${k}=${v}`).join('; ') } })
    expect(res.headers.get('location')).toBe(`${WEB_ORIGIN}/?calendar=not_configured`)
  })

  it('disconnecting forgets the token and revokes it at Google', async () => {
    fakeGoogle()
    await connect()
    expect((await ada.del(BASE)).status).toBe(204)
    expect(outbound.calls.at(-1)!.url).toBe('https://oauth2.googleapis.com/revoke?token=refresh-1')
    expect((await ada.get(BASE)).body.status).toBe('not_connected')
  })
})

describe('the agenda', () => {
  const from = '2026-11-02T00:00:00.000Z'

  it('lists upcoming events for the window, without cancelled ones', async () => {
    fakeGoogle()
    await connect()
    const res = await ada.get(`${BASE}/agenda?from=${from}&days=2&tz=Europe/London`)
    expect(res.status).toBe(200)
    expect(res.body.events.map((e: { id: string; allDay: boolean }) => [e.id, e.allDay])).toEqual([
      ['e1', false],
      ['e2', true],
    ])
    const call = new URL(outbound.calls.at(-1)!.url)
    expect(call.searchParams.get('timeMin')).toBe(from)
    expect(call.searchParams.get('timeMax')).toBe('2026-11-04T00:00:00.000Z')
    expect(call.searchParams.get('timeZone')).toBe('Europe/London')
  })

  it('refreshes the access token when needed, and asks to reconnect once Google refuses it', async () => {
    fakeGoogle()
    await connect()
    // A fresh app has no cached access token, so it must use the stored refresh token.
    const restarted = createApp(deps)
    const cookie = [...ada.jar].map(([k, v]) => `${k}=${v}`).join('; ')
    const agenda = () => restarted.request(`${BASE}/agenda?from=${from}`, { headers: { cookie } })

    expect((await agenda()).status).toBe(200)
    expect(outbound.calls.some((c) => c.url.startsWith('https://oauth2.googleapis.com/token') && String(c.init.body).includes('grant_type=refresh_token'))).toBe(true)

    fakeGoogle({ refreshStatus: 400 })
    const again = createApp(deps)
    expect((await again.request(`${BASE}/agenda?from=${from}&days=3`, { headers: { cookie } })).status).toBe(409)
    expect((await ada.get(BASE)).body.status).toBe('expired')
  })

  it('needs a connection and a valid window', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await ada.get(`${BASE}/agenda?from=${from}`)).status).toBe(409)
    expect((await ada.get(`${BASE}/agenda?from=yesterday`)).status).toBe(400)
    expect((await ada.get(`${BASE}/agenda?from=${from}&days=90`)).status).toBe(400)
  })
})

describe('toAgenda', () => {
  it('drops declined and working-location entries and keeps only https links', () => {
    const rows = toAgenda([
      { id: 'a', summary: 'Declined', start: { dateTime: 'x' }, end: { dateTime: 'y' }, attendees: [{ self: true, responseStatus: 'declined' }] },
      { id: 'b', eventType: 'workingLocation', start: { date: 'x' }, end: { date: 'y' } },
      { id: 'c', start: { dateTime: 'x' }, end: { dateTime: 'y' }, htmlLink: 'javascript:alert(1)' },
    ])
    expect(rows).toEqual([{ id: 'c', title: '(No title)', start: 'x', end: 'y', allDay: false, location: null, url: null, meetUrl: null }])
  })

  it('treats a location that is just a call link as the join link', () => {
    const [linked, place] = toAgenda([
      { id: 'a', start: { dateTime: 'x' }, end: { dateTime: 'y' }, location: ' https://meet.google.com/abc-defg-hij ' },
      { id: 'b', start: { dateTime: 'x' }, end: { dateTime: 'y' }, location: 'Room 4, https://maps.example' },
    ])
    expect([linked.location, linked.meetUrl]).toEqual([null, 'https://meet.google.com/abc-defg-hij'])
    expect([place.location, place.meetUrl]).toEqual(['Room 4, https://maps.example', null])
  })
})
