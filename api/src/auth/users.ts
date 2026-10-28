import type { Sql } from '../db/client.ts'
import type { SessionUser } from './sessions.ts'

export interface UserRow {
  id: string
  email: string
  email_verified_at: Date | null
  password_hash: string | null
}

export const toSessionUser = (u: UserRow): SessionUser => ({
  id: u.id,
  email: u.email,
  emailVerified: u.email_verified_at !== null,
  hasPassword: u.password_hash !== null,
})

/**
 * Returns the account for an email whose ownership was just proven (magic link, Google, Atlassian),
 * creating it if needed. If the account exists but was never verified, its password and sessions are
 * dropped: whoever set them never proved they own the address (account pre-hijacking).
 */
export function claimVerifiedEmail(sql: Sql, email: string): Promise<UserRow> {
  return sql.begin(async (tx) => {
    const [existing] = await tx<UserRow[]>`
      SELECT id, email, email_verified_at, password_hash FROM users WHERE email = ${email} FOR UPDATE`
    if (existing?.email_verified_at) return existing
    if (!existing) {
      const [created] = await tx<UserRow[]>`
        INSERT INTO users (email, email_verified_at) VALUES (${email}, now())
        RETURNING id, email, email_verified_at, password_hash`
      return created
    }
    await tx`DELETE FROM sessions WHERE user_id = ${existing.id}`
    const [claimed] = await tx<UserRow[]>`
      UPDATE users SET email_verified_at = now(), password_hash = NULL WHERE id = ${existing.id}
      RETURNING id, email, email_verified_at, password_hash`
    return claimed
  })
}
