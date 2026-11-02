import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setupApp } from './helpers.ts'

const { app, client, outbound } = setupApp()

let ada: ReturnType<typeof client>

beforeEach(async () => {
  ada = client()
  await ada.post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
})

const pr = (extra = {}) => ({
  id: 'PR_1',
  repo: 'acme/web',
  number: 42,
  title: 'Fix login redirect',
  url: 'https://github.com/acme/web/pull/42',
  status: 'failed',
  section: 'needs',
  role: 'author',
  reason: '2 checks failing',
  unreadCount: 3,
  latestEventId: 17,
  lastActivityAt: '2026-11-01T09:00:00.000Z',
  ...extra,
})

/** What Mergewatch's server sends: a bearer token, JSON, and no browser Origin or cookies. */
const inbound = (method: string, path: string, token: string | null, body?: unknown) =>
  app.request(`/api/inbound/mergewatch${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const connect = async () => (await ada.post('/api/integrations/mergewatch/token')).body.token as string

describe('connecting Mergewatch', () => {
  it('needs a session to issue a token', async () => {
    expect((await client().post('/api/integrations/mergewatch/token')).status).toBe(401)
  })

  it('issues a token that identifies the user, and a new token revokes the old one', async () => {
    expect((await ada.get('/api/integrations/mergewatch')).body).toEqual({ connected: false, lastPushAt: null })
    const first = await connect()
    expect(first).toMatch(/^rattle_mw_/)

    const who = await inbound('GET', '/whoami', first)
    expect(await who.json()).toEqual({ email: 'ada@example.com' })

    const second = await connect()
    expect((await inbound('GET', '/whoami', first)).status).toBe(401)
    expect((await inbound('GET', '/whoami', second)).status).toBe(200)
  })

  it('rejects missing and unknown tokens', async () => {
    await connect()
    expect((await inbound('GET', '/whoami', null)).status).toBe(401)
    expect((await inbound('GET', '/whoami', 'rattle_mw_nope')).status).toBe(401)
  })
})

describe('receiving PRs', () => {
  it('replaces the set on every push, so resolved PRs disappear', async () => {
    const token = await connect()
    const push1 = await inbound('PUT', '/prs', token, { prs: [pr(), pr({ id: 'PR_2', number: 43, section: 'waiting', status: 'waiting' })] })
    expect(push1.status).toBe(204)
    expect((await ada.get('/api/integrations/mergewatch/prs')).body.prs.map((p: { id: string }) => p.id).sort()).toEqual(['PR_1', 'PR_2'])

    await inbound('PUT', '/prs', token, { prs: [pr({ status: 'review', reason: 'Review requested' })] })
    const { prs } = (await ada.get('/api/integrations/mergewatch/prs')).body
    expect(prs).toEqual([{ ...pr({ status: 'review', reason: 'Review requested' }), snoozed: false }])
    expect((await ada.get('/api/integrations/mergewatch')).body.lastPushAt).not.toBeNull()
  })

  it('keeps each user’s PRs separate', async () => {
    const token = await connect()
    await inbound('PUT', '/prs', token, { prs: [pr()] })
    const bob = client()
    await bob.post('/api/auth/signup', { email: 'bob@example.com', password: 'correct horse' })
    expect((await bob.get('/api/integrations/mergewatch/prs')).body.prs).toEqual([])
  })

  it('rejects unsafe links and unknown statuses', async () => {
    const token = await connect()
    expect((await inbound('PUT', '/prs', token, { prs: [pr({ url: 'javascript:alert(1)' })] })).status).toBe(400)
    expect((await inbound('PUT', '/prs', token, { prs: [pr({ section: 'green', status: 'merged' })] })).status).toBe(400)
  })

  it('disconnecting revokes the token and clears the PRs', async () => {
    const token = await connect()
    await inbound('PUT', '/prs', token, { prs: [pr()] })
    expect((await ada.del('/api/integrations/mergewatch')).status).toBe(204)
    expect((await ada.get('/api/integrations/mergewatch/prs')).body.prs).toEqual([])
    expect((await inbound('PUT', '/prs', token, { prs: [pr()] })).status).toBe(401)
  })
})

describe('ticking off a PR', () => {
  const callback = 'mw_rattle_' + 'x'.repeat(43)
  const ids = async () =>
    (await ada.get('/api/integrations/mergewatch/prs')).body.prs.map((p: { id: string; snoozed: boolean }) => [p.id, p.snoozed])

  const connectBothWays = async () => {
    const token = await connect()
    const res = await inbound('POST', '/connect', token, { mergewatchUrl: 'http://localhost:5180/', token: callback })
    expect(res.status).toBe(204)
    return token
  }

  it('snoozes until Mergewatch reports something newer, and marks it seen there', async () => {
    const token = await connectBothWays()
    await inbound('PUT', '/prs', token, { prs: [pr(), pr({ id: 'PR_2', latestEventId: 4 })] })

    const res = await ada.post('/api/integrations/mergewatch/prs/PR_1/snooze')
    expect(res.body).toEqual({ markedSeen: true })
    expect(outbound.calls).toHaveLength(1)
    const [call] = outbound.calls
    expect(call.url).toBe('http://localhost:5180/api/inbound/rattle/prs/PR_1/seen')
    expect(new Headers(call.init.headers).get('authorization')).toBe(`Bearer ${callback}`)
    expect(new Headers(call.init.headers).get('x-mergewatch')).toBe('1')
    expect(JSON.parse(String(call.init.body))).toEqual({ eventId: 17 })
    expect(await ids()).toEqual(expect.arrayContaining([['PR_1', true], ['PR_2', false]]))

    // Same event: still snoozed. A newer one: back on the list.
    await inbound('PUT', '/prs', token, { prs: [pr(), pr({ id: 'PR_2', latestEventId: 4 })] })
    expect(await ids()).toEqual(expect.arrayContaining([['PR_1', true]]))
    await inbound('PUT', '/prs', token, { prs: [pr({ latestEventId: 18 }), pr({ id: 'PR_2', latestEventId: 4 })] })
    expect(await ids()).toEqual(expect.arrayContaining([['PR_1', false]]))
  })

  it('still snoozes when Mergewatch is unreachable, and can be undone', async () => {
    const token = await connectBothWays()
    await inbound('PUT', '/prs', token, { prs: [pr()] })
    outbound.fail = true
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect((await ada.post('/api/integrations/mergewatch/prs/PR_1/snooze')).body).toEqual({ markedSeen: false })
    expect(await ids()).toEqual([['PR_1', true]])
    expect((await ada.del('/api/integrations/mergewatch/prs/PR_1/snooze')).status).toBe(204)
    expect(await ids()).toEqual([['PR_1', false]])
  })

  it('forgets snoozes for PRs that leave the list', async () => {
    const token = await connectBothWays()
    await inbound('PUT', '/prs', token, { prs: [pr()] })
    await ada.post('/api/integrations/mergewatch/prs/PR_1/snooze')
    await inbound('PUT', '/prs', token, { prs: [] })
    await inbound('PUT', '/prs', token, { prs: [pr()] })
    expect(await ids()).toEqual([['PR_1', false]])
  })

  it('rejects a callback token of the wrong shape and unknown PRs', async () => {
    const token = await connect()
    expect((await inbound('POST', '/connect', token, { mergewatchUrl: 'http://localhost:5180', token: 'nope' })).status).toBe(400)
    expect((await ada.post('/api/integrations/mergewatch/prs/PR_X/snooze')).status).toBe(404)
  })
})
