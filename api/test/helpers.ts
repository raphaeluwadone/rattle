import { afterAll, beforeAll, beforeEach } from 'vitest'
import { createApp } from '../src/app.ts'
import { createOAuthRegistry, type ClientCredentials, type OAuthProfile, type OAuthProvider } from '../src/auth/oauth.ts'
import { createSql } from '../src/db/client.ts'
import { createSecretBox } from '../src/lib/secretBox.ts'
import { migrate } from '../src/db/migrate.ts'

export const WEB_ORIGIN = 'http://localhost:5173'

/** Stand-in identity provider: any code it issued exchanges for `profile`. */
export function fakeProvider() {
  const state = { profile: { id: 'idp-1', email: 'grace@example.com', emailVerified: true } as OAuthProfile, failExchange: false }
  const provider: OAuthProvider = {
    authorizeUrl: ({ state: s, redirectUri }) => `https://idp.test/authorize?state=${s}&redirect_uri=${encodeURIComponent(redirectUri)}`,
    exchange: async ({ code }) => {
      if (state.failExchange || code !== 'good-code') throw new Error('exchange failed')
      return 'access-token'
    },
    profile: async () => state.profile,
  }
  return { provider, state }
}

export function setupApp() {
  const sql = createSql(process.env.DATABASE_URL!)
  const sent: { email: string; url: string }[] = []
  const google = fakeProvider()
  const atlassian = fakeProvider()
  const configuredWith: Partial<Record<string, ClientCredentials>> = {}
  /** Requests the API made to other apps, and the status those apps answer with. */
  const outbound = {
    calls: [] as { url: string; init: RequestInit }[],
    status: 200,
    fail: false,
    /** Answers instead of `status` when set. */
    respond: null as ((url: string, init: RequestInit) => Response) | null,
  }
  const fakeFetch = (async (url: URL | string, init: RequestInit = {}) => {
    outbound.calls.push({ url: String(url), init })
    if (outbound.fail) throw new TypeError('fetch failed')
    return outbound.respond?.(String(url), init) ?? new Response(null, { status: outbound.status })
  }) as typeof fetch
  const deps = {
    sql,
    mailer: { sendMagicLink: async (email: string, url: string) => void sent.push({ email, url }) },
    secrets: createSecretBox(Buffer.alloc(32, 1).toString('base64')),
    fetch: fakeFetch,
    webOrigin: WEB_ORIGIN,
    secureCookies: false,
    // Google starts configured; Atlassian only after the setup endpoint is called.
    oauth: createOAuthRegistry(
      { google: { clientId: 'gid', clientSecret: 'gsecret' } },
      {
        google: (creds) => ((configuredWith.google = creds), google.provider),
        atlassian: (creds) => ((configuredWith.atlassian = creds), atlassian.provider),
      },
    ),
    oauthSetup: true,
  }
  const app = createApp(deps)

  beforeAll(() => migrate(sql, () => {}))
  beforeEach(async () => {
    await sql`TRUNCATE users, magic_link_tokens CASCADE`
    sent.length = 0
    outbound.calls.length = 0
    outbound.status = 200
    outbound.fail = false
    outbound.respond = null
    google.state.profile = { id: 'idp-1', email: 'grace@example.com', emailVerified: true }
    google.state.failExchange = false
  })
  afterAll(() => sql.end())

  /** Minimal cookie-jar client for one simulated browser. Path scoping is ignored. */
  const client = () => {
    const jar = new Map<string, string>()
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          origin: WEB_ORIGIN,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const setCookies = res.headers.getSetCookie()
      for (const header of setCookies) {
        const [pair] = header.split(';')
        const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]
        if (value && !/Max-Age=0/i.test(header)) jar.set(name, value)
        else jar.delete(name)
      }
      const text = await res.text()
      return {
        status: res.status,
        body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null,
        setCookie: setCookies.join('\n') || null,
        location: res.headers.get('location'),
      }
    }
    return {
      jar,
      get: (p: string) => call('GET', p),
      post: (p: string, b?: unknown) => call('POST', p, b ?? {}),
      patch: (p: string, b: unknown) => call('PATCH', p, b),
      del: (p: string) => call('DELETE', p),
    }
  }

  return { sql, app, deps, sent, client, outbound, google: google.state, configuredWith }
}
