import { afterAll, beforeAll, beforeEach } from 'vitest'
import { createApp } from '../src/app.ts'
import { createSql } from '../src/db/client.ts'
import { migrate } from '../src/db/migrate.ts'

export const WEB_ORIGIN = 'http://localhost:5173'

export function setupApp() {
  const sql = createSql(process.env.DATABASE_URL!)
  const sent: { email: string; url: string }[] = []
  const app = createApp({
    sql,
    mailer: { sendMagicLink: async (email, url) => void sent.push({ email, url }) },
    webOrigin: WEB_ORIGIN,
    secureCookies: false,
  })

  beforeAll(() => migrate(sql, () => {}))
  beforeEach(async () => {
    await sql`TRUNCATE users, magic_link_tokens CASCADE`
    sent.length = 0
  })
  afterAll(() => sql.end())

  /** Minimal cookie-carrying client for one simulated browser. */
  const client = () => {
    let cookie = ''
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(cookie ? { cookie } : {}),
          origin: WEB_ORIGIN,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
      const text = await res.text()
      return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: set }
    }
    return {
      get: (p: string) => call('GET', p),
      post: (p: string, b?: unknown) => call('POST', p, b ?? {}),
      patch: (p: string, b: unknown) => call('PATCH', p, b),
      del: (p: string) => call('DELETE', p),
    }
  }

  return { sql, app, sent, client }
}
