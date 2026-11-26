import type { OAuthRegistry } from './auth/oauth.ts'
import type { SessionUser } from './auth/sessions.ts'
import type { Sql } from './db/client.ts'
import type { Mailer } from './lib/mailer.ts'
import type { SecretBox } from './lib/secretBox.ts'

export interface Deps {
  sql: Sql
  /** Null turns magic-link sign-in off. */
  mailer: Mailer | null
  secrets: SecretBox
  /** Outbound HTTP to other apps; swapped in tests. */
  fetch: typeof fetch
  webOrigin: string
  secureCookies: boolean
  oauth: OAuthRegistry
  /** Lets the web app enter OAuth client credentials at runtime. Never on in production. */
  oauthSetup: boolean
}

export interface AppEnv {
  Variables: { user: SessionUser }
}
