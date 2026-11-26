import { describe, expect, it } from 'vitest'
import { atlassianProvider, googleProvider } from '../src/auth/oauth.ts'
import { createApp } from '../src/app.ts'
import { setupApp, WEB_ORIGIN } from './helpers.ts'

const { sql, client, google, deps, configuredWith } = setupApp()

type Browser = ReturnType<typeof client>

/** Runs start → provider → callback the way a browser would, returning the callback response. */
async function signInWithGoogle(b: Browser, { code = 'good-code', tamperState = false } = {}) {
  const start = await b.get('/api/auth/oauth/google/start')
  const state = new URL(start.location!).searchParams.get('state')!
  return b.get(`/api/auth/oauth/google/callback?code=${code}&state=${tamperState ? state + 'x' : state}`)
}

describe('oauth sign-in', () => {
  it('lists configured providers and whether setup is allowed', async () => {
    expect((await client().get('/api/auth/providers')).body).toEqual({ providers: ['google'], setup: true, magicLink: true })
    expect((await client().get('/api/auth/oauth/atlassian/start')).status).toBe(404)
  })

  it('starts with a state cookie scoped to the oauth path', async () => {
    const start = await client().get('/api/auth/oauth/google/start')
    expect(start.status).toBe(302)
    expect(start.location).toMatch(/^https:\/\/idp\.test\/authorize\?state=/)
    expect(start.location).toContain(encodeURIComponent(`${WEB_ORIGIN}/api/auth/oauth/google/callback`))
    expect(start.setCookie).toMatch(/rattle_oauth=google\..+; .*Path=\/api\/auth\/oauth/)
    expect(start.setCookie).toMatch(/HttpOnly/)
  })

  it('creates a verified account, links it, and signs in', async () => {
    const b = client()
    const res = await signInWithGoogle(b)
    expect(res).toMatchObject({ status: 302, location: `${WEB_ORIGIN}/` })
    expect(b.jar.has('rattle_oauth')).toBe(false)
    expect((await b.get('/api/auth/me')).body.user).toMatchObject({ email: 'grace@example.com', emailVerified: true, hasPassword: false })
    expect(await sql`SELECT provider, provider_user_id FROM oauth_accounts`).toEqual([{ provider: 'google', provider_user_id: 'idp-1' }])
  })

  it('finds a returning user by provider id even after their email changes', async () => {
    await signInWithGoogle(client())
    google.profile = { id: 'idp-1', email: 'grace@new.example', emailVerified: true }
    const b = client()
    await signInWithGoogle(b)
    expect((await b.get('/api/auth/me')).body.user.email).toBe('grace@example.com')
    expect(await sql`SELECT 1 FROM users`).toHaveLength(1)
  })

  it('joins an existing verified account with the same email', async () => {
    const [{ id }] = await sql`INSERT INTO users (email, email_verified_at) VALUES ('ada@example.com', now()) RETURNING id`
    google.profile = { id: 'idp-2', email: 'ADA@example.com', emailVerified: true }
    const g = client()
    await signInWithGoogle(g)
    expect((await g.get('/api/auth/me')).body.user.id).toBe(id)
  })

  it('takes over an unverified password account, dropping its password and sessions', async () => {
    const squatter = client()
    await squatter.post('/api/auth/signup', { email: 'grace@example.com', password: 'squatter pass' })
    const owner = client()
    await signInWithGoogle(owner)
    expect((await owner.get('/api/auth/me')).body.user).toMatchObject({ emailVerified: true, hasPassword: false })
    expect((await squatter.get('/api/auth/me')).status).toBe(401)
    expect((await client().post('/api/auth/login', { email: 'grace@example.com', password: 'squatter pass' })).status).toBe(401)
  })

  it.each([
    ['a tampered state', { tamperState: true }, 'expired'],
    ['a failed code exchange', { code: 'bad-code' }, 'failed'],
  ])('rejects %s', async (_label, opts, code) => {
    const b = client()
    const res = await signInWithGoogle(b, opts)
    expect(res.location).toBe(`${WEB_ORIGIN}/?auth_error=${code}`)
    expect(b.jar.has('rattle_session')).toBe(false)
  })

  it('rejects a callback with no state cookie (login CSRF)', async () => {
    const start = await client().get('/api/auth/oauth/google/start')
    const state = new URL(start.location!).searchParams.get('state')!
    const victim = client()
    const res = await victim.get(`/api/auth/oauth/google/callback?code=good-code&state=${state}`)
    expect(res.location).toBe(`${WEB_ORIGIN}/?auth_error=expired`)
    expect(victim.jar.has('rattle_session')).toBe(false)
  })

  it('reports a cancelled consent screen', async () => {
    const b = client()
    await b.get('/api/auth/oauth/google/start')
    const res = await b.get('/api/auth/oauth/google/callback?error=access_denied')
    expect(res.location).toBe(`${WEB_ORIGIN}/?auth_error=cancelled`)
  })

  it('refuses unverified provider emails', async () => {
    google.profile = { id: 'idp-3', email: 'eve@example.com', emailVerified: false }
    const res = await signInWithGoogle(client())
    expect(res.location).toBe(`${WEB_ORIGIN}/?auth_error=unverified_email`)
    expect(await sql`SELECT 1 FROM users`).toHaveLength(0)
  })
})

describe('dev setup', () => {
  it('configures a provider in memory so sign-in can start', async () => {
    const res = await client().post('/api/auth/oauth/atlassian/setup', { clientId: ' aid ', clientSecret: 'asecret' })
    expect(res.status).toBe(204)
    expect(configuredWith.atlassian).toEqual({ clientId: 'aid', clientSecret: 'asecret' })
    expect((await client().get('/api/auth/providers')).body.providers).toEqual(['google', 'atlassian'])
    expect((await client().get('/api/auth/oauth/atlassian/start')).status).toBe(302)
  })

  it('validates credentials and provider names', async () => {
    expect((await client().post('/api/auth/oauth/google/setup', { clientId: 'has space', clientSecret: 'x' })).status).toBe(400)
    expect((await client().post('/api/auth/oauth/google/setup', { clientId: 'x' })).status).toBe(400)
    expect((await client().post('/api/auth/oauth/github/setup', { clientId: 'x', clientSecret: 'y' })).status).toBe(404)
  })

  it('does not exist when setup is off (production)', async () => {
    const prod = createApp({ ...deps, oauthSetup: false })
    const res = await prod.request('/api/auth/oauth/google/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: WEB_ORIGIN },
      body: JSON.stringify({ clientId: 'evil', clientSecret: 'evil' }),
    })
    expect(res.status).toBe(404)
    expect(await (await prod.request('/api/auth/providers')).json()).toMatchObject({ setup: false })
  })
})

describe('provider clients', () => {
  const creds = { clientId: 'cid', clientSecret: 'secret' }
  const recorder = (responses: Record<string, unknown>) => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify(responses[url]), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    return { calls, fetchFn }
  }

  it('google uses PKCE and maps userinfo', async () => {
    const { calls, fetchFn } = recorder({
      'https://oauth2.googleapis.com/token': { access_token: 'at' },
      'https://openidconnect.googleapis.com/v1/userinfo': { sub: '123', email: 'a@b.co', email_verified: true },
    })
    const g = googleProvider(creds, fetchFn)
    const url = new URL(g.authorizeUrl({ state: 's', codeVerifier: 'v', redirectUri: 'http://x/cb' }))
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')).toBe('openid email')
    expect(await g.exchange({ code: 'c', codeVerifier: 'v', redirectUri: 'http://x/cb' })).toBe('at')
    expect(String(calls[0].init?.body)).toContain('code_verifier=v')
    expect(await g.profile('at')).toEqual({ id: '123', email: 'a@b.co', emailVerified: true })
    expect((calls[1].init?.headers as Record<string, string>).authorization).toBe('Bearer at')
  })

  it('atlassian requests read:me consent and maps /me', async () => {
    const { calls, fetchFn } = recorder({
      'https://auth.atlassian.com/oauth/token': { access_token: 'at' },
      'https://api.atlassian.com/me': { account_id: 'acc-1', email: 'a@b.co' },
    })
    const a = atlassianProvider(creds, fetchFn)
    const url = new URL(a.authorizeUrl({ state: 's', codeVerifier: 'v', redirectUri: 'http://x/cb' }))
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ audience: 'api.atlassian.com', scope: 'read:me', prompt: 'consent' })
    await a.exchange({ code: 'c', codeVerifier: 'v', redirectUri: 'http://x/cb' })
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ grant_type: 'authorization_code', code: 'c' })
    expect(await a.profile('at')).toEqual({ id: 'acc-1', email: 'a@b.co', emailVerified: true })
  })
})
