import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { oauthRoutes } from './auth/oauthRoutes.ts'
import { authRoutes } from './auth/routes.ts'
import { googleCalendarRoutes } from './integrations/googleCalendar.ts'
import { mergewatchInboundRoutes, mergewatchRoutes } from './integrations/mergewatch.ts'
import { taskRoutes } from './tasks/routes.ts'
import type { AppEnv, Deps } from './types.ts'

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>()

  app.use(secureHeaders())
  // No CORS is configured, so cross-site JSON requests already fail preflight; this covers form posts.
  app.use(csrf({ origin: deps.webOrigin }))
  app.use(bodyLimit({ maxSize: 64 * 1024 }))

  app.get('/api/health', (c) => c.json({ ok: true }))
  app.route('/api/auth/oauth', oauthRoutes(deps))
  app.route('/api/auth', authRoutes(deps))
  app.route('/api/tasks', taskRoutes(deps))
  app.route('/api/integrations/mergewatch', mergewatchRoutes(deps))
  app.route('/api/inbound/mergewatch', mergewatchInboundRoutes(deps))
  app.route('/api/integrations/google-calendar', googleCalendarRoutes(deps))

  app.notFound((c) => c.json({ error: 'Not found' }, 404))
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
    console.error(err)
    return c.json({ error: 'Something went wrong' }, 500)
  })

  return app
}
