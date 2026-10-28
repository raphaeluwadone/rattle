import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Sql } from '../db/client.ts'
import { generateToken, sha256 } from './crypto.ts'

export const SESSION_COOKIE = 'rattle_session'
const DAY_MS = 86_400_000
const SESSION_DAYS = 30
const RENEW_WITHIN_DAYS = 15

export interface SessionUser {
  id: string
  email: string
  emailVerified: boolean
  hasPassword: boolean
}

interface SessionRow {
  user_id: string
  expires_at: Date
  email: string
  email_verified_at: Date | null
  password_hash: string | null
}

export async function createSession(sql: Sql, userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken()
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS)
  await sql`INSERT INTO sessions (id, user_id, expires_at) VALUES (${sha256(token)}, ${userId}, ${expiresAt})`
  return { token, expiresAt }
}

/** Looks up the session for `token`, sliding its expiry forward when it's past halfway. */
export async function validateSession(sql: Sql, token: string): Promise<{ user: SessionUser; expiresAt: Date } | null> {
  const id = sha256(token)
  const [row] = await sql<SessionRow[]>`
    SELECT s.user_id, s.expires_at, u.email, u.email_verified_at, u.password_hash
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ${id}`
  if (!row) return null
  if (row.expires_at.getTime() <= Date.now()) {
    await sql`DELETE FROM sessions WHERE id = ${id}`
    return null
  }
  let expiresAt = row.expires_at
  if (expiresAt.getTime() - Date.now() < RENEW_WITHIN_DAYS * DAY_MS) {
    expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS)
    await sql`UPDATE sessions SET expires_at = ${expiresAt} WHERE id = ${id}`
  }
  return {
    user: { id: row.user_id, email: row.email, emailVerified: row.email_verified_at !== null, hasPassword: row.password_hash !== null },
    expiresAt,
  }
}

export async function deleteSession(sql: Sql, token: string) {
  await sql`DELETE FROM sessions WHERE id = ${sha256(token)}`
}

export function setSessionCookie(c: Context, token: string, expiresAt: Date, secure: boolean) {
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, sameSite: 'Lax', secure, path: '/', expires: expiresAt })
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export const readSessionCookie = (c: Context) => getCookie(c, SESSION_COOKIE)
