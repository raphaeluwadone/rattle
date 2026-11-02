import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { createOAuthRegistry } from './auth/oauth.ts'
import { config } from './config.ts'
import { createSql } from './db/client.ts'
import { migrate } from './db/migrate.ts'
import { consoleMailer } from './lib/mailer.ts'
import { createSecretBox } from './lib/secretBox.ts'

if (config.isProduction) {
  // TODO(deploy): wire a real email provider; the console mailer would print login links to logs.
  throw new Error('No production mailer configured')
}

const sql = createSql(config.databaseUrl)
await migrate(sql)

const app = createApp({
  sql,
  mailer: consoleMailer,
  secrets: createSecretBox(config.encryptionKey),
  fetch,
  webOrigin: config.webOrigin,
  secureCookies: config.isProduction,
  oauth: createOAuthRegistry({ google: config.google ?? undefined, atlassian: config.atlassian ?? undefined }),
  oauthSetup: !config.isProduction,
})

const server = serve({ fetch: app.fetch, port: config.port, hostname: '127.0.0.1' }, ({ port }) =>
  console.log(`api listening on http://127.0.0.1:${port}`),
)

const shutdown = async () => {
  server.close()
  await sql.end({ timeout: 5 })
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
