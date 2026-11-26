import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { setupApp } from './helpers.ts'

const { sql, sent, client, app, deps } = setupApp()
const tokenFrom = (url: string) => new URL(url).searchParams.get('token')!

describe('password auth', () => {
  it('signs up, stays signed in, and logs out', async () => {
    const b = client()
    const signup = await b.post('/api/auth/signup', { email: 'Ada@Example.com ', password: 'correct horse' })
    expect(signup.status).toBe(200)
    expect(signup.body.user).toMatchObject({ email: 'ada@example.com', emailVerified: false, hasPassword: true })
    expect(signup.setCookie).toMatch(/rattle_session=.+; .*HttpOnly/i)
    expect(signup.setCookie).toMatch(/SameSite=Lax/i)

    expect((await b.get('/api/auth/me')).body.user.email).toBe('ada@example.com')

    expect((await b.post('/api/auth/logout')).status).toBe(204)
    expect((await b.get('/api/auth/me')).status).toBe(401)
  })

  it('stores only a hash of the password and session token', async () => {
    const b = client()
    const res = await b.post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
    const token = res.setCookie!.split(';')[0].split('=')[1]
    const [user] = await sql`SELECT password_hash FROM users`
    expect(user.password_hash).toMatch(/^scrypt\$/)
    expect(user.password_hash).not.toContain('correct horse')
    expect(await sql`SELECT 1 FROM sessions WHERE id = ${token}`).toHaveLength(0)
  })

  it('refuses a second signup for the same email, whatever the case', async () => {
    await client().post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
    const again = await client().post('/api/auth/signup', { email: 'ADA@example.com', password: 'another one' })
    expect(again.status).toBe(409)
  })

  it('logs in with the right password only, with the same error for unknown emails', async () => {
    await client().post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
    const wrong = await client().post('/api/auth/login', { email: 'ada@example.com', password: 'wrong horse' })
    const unknown = await client().post('/api/auth/login', { email: 'bob@example.com', password: 'wrong horse' })
    expect(wrong.status).toBe(401)
    expect(unknown).toMatchObject({ status: 401, body: wrong.body })
    expect((await client().post('/api/auth/login', { email: 'ada@example.com', password: 'correct horse' })).status).toBe(200)
  })

  it('validates input', async () => {
    expect((await client().post('/api/auth/signup', { email: 'nope', password: 'correct horse' })).status).toBe(400)
    expect((await client().post('/api/auth/signup', { email: 'a@b.co', password: 'short' })).status).toBe(400)
  })

  it('rejects an unknown session cookie', async () => {
    const res = await app.request('/api/auth/me', { headers: { cookie: 'rattle_session=forged' } })
    expect(res.status).toBe(401)
  })
})

describe('magic link', () => {
  it('is off without a mailer', async () => {
    const noMail = createApp({ ...deps, mailer: null })
    const providers = await noMail.request('/api/auth/providers')
    expect(await providers.json()).toMatchObject({ magicLink: false })
    const res = await noMail.request('/api/auth/magic-link', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'grace@example.com' }),
    })
    expect(res.status).toBe(404)
    expect((await client().get('/api/auth/providers')).body).toMatchObject({ magicLink: true })
  })

  it('creates a verified account on first use and signs in', async () => {
    const b = client()
    expect((await b.post('/api/auth/magic-link', { email: 'grace@example.com' })).status).toBe(204)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toMatch(/^http:\/\/localhost:5173\/auth\/verify\?token=/)

    const verify = await b.post('/api/auth/magic-link/verify', { token: tokenFrom(sent[0].url) })
    expect(verify.status).toBe(200)
    expect(verify.body.user).toMatchObject({ email: 'grace@example.com', emailVerified: true, hasPassword: false })
    expect((await b.get('/api/auth/me')).status).toBe(200)
  })

  it('works only once', async () => {
    await client().post('/api/auth/magic-link', { email: 'grace@example.com' })
    const token = tokenFrom(sent[0].url)
    expect((await client().post('/api/auth/magic-link/verify', { token })).status).toBe(200)
    expect((await client().post('/api/auth/magic-link/verify', { token })).status).toBe(400)
  })

  it('rejects expired links', async () => {
    await client().post('/api/auth/magic-link', { email: 'grace@example.com' })
    await sql`UPDATE magic_link_tokens SET expires_at = now() - interval '1 minute'`
    expect((await client().post('/api/auth/magic-link/verify', { token: tokenFrom(sent[0].url) })).status).toBe(400)
  })

  it('only keeps the newest link for an email', async () => {
    await client().post('/api/auth/magic-link', { email: 'grace@example.com' })
    await client().post('/api/auth/magic-link', { email: 'grace@example.com' })
    expect((await client().post('/api/auth/magic-link/verify', { token: tokenFrom(sent[0].url) })).status).toBe(400)
    expect((await client().post('/api/auth/magic-link/verify', { token: tokenFrom(sent[1].url) })).status).toBe(200)
  })

  it('claiming an unverified password account drops its password and sessions', async () => {
    const squatter = client()
    await squatter.post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
    await client().post('/api/auth/magic-link', { email: 'ada@example.com' })
    const verify = await client().post('/api/auth/magic-link/verify', { token: tokenFrom(sent[0].url) })
    expect(verify.body.user).toMatchObject({ emailVerified: true, hasPassword: false })
    expect((await squatter.get('/api/auth/me')).status).toBe(401)
  })

  it('leaves a verified account alone', async () => {
    const first = client()
    await first.post('/api/auth/magic-link', { email: 'ada@example.com' })
    await first.post('/api/auth/magic-link/verify', { token: tokenFrom(sent[0].url) })
    await client().post('/api/auth/magic-link', { email: 'ada@example.com' })
    await client().post('/api/auth/magic-link/verify', { token: tokenFrom(sent[1].url) })
    expect((await first.get('/api/auth/me')).status).toBe(200)
  })

  it('rate limits requests per email', async () => {
    const statuses = []
    for (let i = 0; i < 6; i++) statuses.push((await client().post('/api/auth/magic-link', { email: 'spam@example.com' })).status)
    expect(statuses.slice(0, 5).every((s) => s === 204)).toBe(true)
    expect(statuses[5]).toBe(429)
  })
})

describe('csrf', () => {
  it('blocks cross-site form posts', async () => {
    const res = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' },
      body: '',
    })
    expect(res.status).toBe(403)
  })
})
