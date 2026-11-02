import { Hono, type MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireUser } from '../auth/routes.ts'
import { generateToken, sha256 } from '../auth/crypto.ts'
import { parseJson } from '../lib/http.ts'
import type { AppEnv, Deps } from '../types.ts'

const TOKEN_PREFIX = 'rattle_mw_'
const PEER_TOKEN = /^mw_rattle_[A-Za-z0-9_-]{20,100}$/
export const MAX_PRS = 100
const PEER_TIMEOUT_MS = 5_000

const STATUSES = ['failed', 'changes', 'conflict', 'stale', 'review', 'running', 'waiting', 'manual', 'approved'] as const
const ROLES = ['author', 'reviewer', 'ticket_owner', 'watching', 'observer'] as const

const pr = z.object({
  id: z.string().min(1).max(100),
  repo: z.string().min(1).max(140),
  number: z.number().int().positive(),
  title: z.string().min(1).max(500),
  // Rendered as a link, so only http(s).
  url: z.url({ protocol: /^https?$/ }).max(500),
  status: z.enum(STATUSES),
  section: z.enum(['needs', 'waiting']),
  role: z.enum(ROLES),
  reason: z.string().max(300).default(''),
  unreadCount: z.number().int().min(0).default(0),
  latestEventId: z.number().int().min(0).default(0),
  lastActivityAt: z.iso.datetime({ offset: true }),
})
const pushSchema = z.object({ prs: z.array(pr).max(MAX_PRS) })

export type PrItem = z.infer<typeof pr> & { snoozed: boolean }

interface PrRow {
  node_id: string
  repo: string
  number: number
  title: string
  url: string
  status: PrItem['status']
  section: PrItem['section']
  role: PrItem['role']
  reason: string
  unread_count: number
  latest_event_id: string
  last_activity_at: Date
  snoozed: boolean
}

const toItem = (r: PrRow): PrItem => ({
  id: r.node_id,
  repo: r.repo,
  number: r.number,
  title: r.title,
  url: r.url,
  status: r.status,
  section: r.section,
  role: r.role,
  reason: r.reason,
  unreadCount: r.unread_count,
  latestEventId: Number(r.latest_event_id),
  lastActivityAt: r.last_activity_at.toISOString(),
  snoozed: r.snoozed,
})

/** Session routes the Rattle web app uses to connect Mergewatch and read its PRs. */
export function mergewatchRoutes(deps: Deps) {
  const { sql, secrets } = deps

  /** Tells Mergewatch the PR was seen up to `eventId`. False when it can't be reached or refuses. */
  const markSeenInMergewatch = async (userId: string, nodeId: string, eventId: number): Promise<boolean> => {
    const [peer] = await sql<{ peer_url: string | null; peer_token_enc: string | null }[]>`
      SELECT peer_url, peer_token_enc FROM integrations WHERE user_id = ${userId} AND provider = 'mergewatch'`
    if (!peer?.peer_url || !peer.peer_token_enc) return false
    try {
      const res = await deps.fetch(new URL(`/api/inbound/rattle/prs/${encodeURIComponent(nodeId)}/seen`, peer.peer_url), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secrets.open(peer.peer_token_enc)}`,
          'content-type': 'application/json',
          // Mergewatch's CSRF guard wants this on every write.
          'x-mergewatch': '1',
        },
        body: JSON.stringify({ eventId }),
        signal: AbortSignal.timeout(PEER_TIMEOUT_MS),
      })
      return res.ok
    } catch (err) {
      console.error('Marking seen in Mergewatch failed', err)
      return false
    }
  }

  return new Hono<AppEnv>()
    .use(requireUser(deps))

    .get('/', async (c) => {
      const [row] = await sql<{ last_push_at: Date | null }[]>`
        SELECT last_push_at FROM integrations WHERE user_id = ${c.get('user').id} AND provider = 'mergewatch'`
      return c.json({ connected: !!row, lastPushAt: row?.last_push_at?.toISOString() ?? null })
    })

    // Issues a fresh token, revoking any earlier one. Only its hash is kept.
    .post('/token', async (c) => {
      const token = TOKEN_PREFIX + generateToken()
      await sql`
        INSERT INTO integrations (user_id, provider, token_hash) VALUES (${c.get('user').id}, 'mergewatch', ${sha256(token)})
        ON CONFLICT (user_id, provider) DO UPDATE SET token_hash = EXCLUDED.token_hash, last_push_at = NULL`
      return c.json({ token }, 201)
    })

    .delete('/', async (c) => {
      const userId = c.get('user').id
      await sql.begin(async (tx) => {
        await tx`DELETE FROM integrations WHERE user_id = ${userId} AND provider = 'mergewatch'`
        await tx`DELETE FROM pr_items WHERE user_id = ${userId}`
        await tx`DELETE FROM pr_snoozes WHERE user_id = ${userId}`
      })
      return c.body(null, 204)
    })

    .get('/prs', async (c) => {
      const rows = await sql<PrRow[]>`
        SELECT p.node_id, p.repo, p.number, p.title, p.url, p.status, p.section, p.role, p.reason, p.unread_count,
               p.latest_event_id, p.last_activity_at, coalesce(s.event_id >= p.latest_event_id, false) AS snoozed
        FROM pr_items p
        LEFT JOIN pr_snoozes s ON s.user_id = p.user_id AND s.node_id = p.node_id
        WHERE p.user_id = ${c.get('user').id}`
      return c.json({ prs: rows.map(toItem) })
    })

    // Hides the PR until something new happens on it, and marks it seen in Mergewatch.
    .post('/prs/:id/snooze', async (c) => {
      const userId = c.get('user').id
      const nodeId = c.req.param('id')
      const [item] = await sql<{ latest_event_id: string }[]>`
        SELECT latest_event_id FROM pr_items WHERE user_id = ${userId} AND node_id = ${nodeId}`
      if (!item) throw new HTTPException(404, { message: 'Pull request not found' })
      const eventId = Number(item.latest_event_id)
      await sql`
        INSERT INTO pr_snoozes (user_id, node_id, event_id) VALUES (${userId}, ${nodeId}, ${eventId})
        ON CONFLICT (user_id, node_id) DO UPDATE SET event_id = EXCLUDED.event_id`
      return c.json({ markedSeen: await markSeenInMergewatch(userId, nodeId, eventId) })
    })

    .delete('/prs/:id/snooze', async (c) => {
      await sql`DELETE FROM pr_snoozes WHERE user_id = ${c.get('user').id} AND node_id = ${c.req.param('id')}`
      return c.body(null, 204)
    })
}

type InboundEnv = { Variables: { userId: string; email: string } }

/** Routes Mergewatch's server calls with the bearer token. No cookies involved. */
const connectSchema = z.object({
  mergewatchUrl: z.url({ protocol: /^https?$/ }).max(500),
  token: z.string().regex(PEER_TOKEN),
})

export function mergewatchInboundRoutes({ sql, secrets }: Deps) {
  const bearer: MiddlewareHandler<InboundEnv> = async (c, next) => {
    const token = c.req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    const [row] = token?.startsWith(TOKEN_PREFIX)
      ? await sql<{ user_id: string; email: string }[]>`
          SELECT i.user_id, u.email FROM integrations i JOIN users u ON u.id = i.user_id
          WHERE i.provider = 'mergewatch' AND i.token_hash = ${sha256(token)}`
      : []
    if (!row) throw new HTTPException(401, { message: 'Invalid Rattle token' })
    c.set('userId', row.user_id)
    c.set('email', row.email)
    await next()
  }

  return new Hono<InboundEnv>()
    .use(bearer)

    .get('/whoami', (c) => c.json({ email: c.get('email') }))

    // Mergewatch hands over a token of its own so ticking a PR here can mark it seen there.
    .post('/connect', async (c) => {
      const { mergewatchUrl, token } = await parseJson(c, connectSchema)
      await sql`
        UPDATE integrations SET peer_url = ${new URL(mergewatchUrl).origin}, peer_token_enc = ${secrets.seal(token)}
        WHERE user_id = ${c.get('userId')} AND provider = 'mergewatch'`
      return c.body(null, 204)
    })

    // The full current set: anything not in it has stopped needing the user.
    .put('/prs', async (c) => {
      const { prs } = await parseJson(c, pushSchema)
      const userId = c.get('userId')
      const rows = prs.map((p) => ({
        user_id: userId,
        node_id: p.id,
        repo: p.repo,
        number: p.number,
        title: p.title,
        url: p.url,
        status: p.status,
        section: p.section,
        role: p.role,
        reason: p.reason,
        unread_count: p.unreadCount,
        latest_event_id: p.latestEventId,
        last_activity_at: p.lastActivityAt,
      }))
      await sql.begin(async (tx) => {
        await tx`DELETE FROM pr_items WHERE user_id = ${userId}`
        // Snoozes for PRs that have left the list would otherwise hide them if they ever come back.
        await tx`DELETE FROM pr_snoozes WHERE user_id = ${userId} AND node_id <> ALL(${tx.array(rows.map((r) => r.node_id))}::text[])`
        if (rows.length) await tx`INSERT INTO pr_items ${tx(rows)}`
        await tx`UPDATE integrations SET last_push_at = now() WHERE user_id = ${userId} AND provider = 'mergewatch'`
      })
      return c.body(null, 204)
    })
}
