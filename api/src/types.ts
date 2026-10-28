import type { OAuthProvider, ProviderName } from './auth/oauth.ts'
import type { SessionUser } from './auth/sessions.ts'
import type { Sql } from './db/client.ts'
import type { Mailer } from './lib/mailer.ts'

export interface Deps {
  sql: Sql
  mailer: Mailer
  webOrigin: string
  secureCookies: boolean
  oauthProviders: Partial<Record<ProviderName, OAuthProvider>>
}

export interface AppEnv {
  Variables: { user: SessionUser }
}
