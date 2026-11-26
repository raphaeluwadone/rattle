import { createApp } from './app.ts'
import { createOAuthRegistry } from './auth/oauth.ts'
import { config } from './config.ts'
import { createSql } from './db/client.ts'
import { createSecretBox } from './lib/secretBox.ts'

// Vercel entry. Migrations run in the build step, not here.
// TODO(deploy): pass a real mailer to turn magic-link sign-in back on.
export default createApp({
  sql: createSql(config.databaseUrl),
  mailer: null,
  secrets: createSecretBox(config.encryptionKey),
  fetch,
  webOrigin: config.webOrigin,
  secureCookies: true,
  oauth: createOAuthRegistry({ google: config.google ?? undefined, atlassian: config.atlassian ?? undefined }),
  oauthSetup: false,
})
