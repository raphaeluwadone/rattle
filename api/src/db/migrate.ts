import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createSql, type Sql } from './client.ts'

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url))

export async function migrate(sql: Sql, log: (msg: string) => void = console.log) {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
  const applied = new Set((await sql<{ name: string }[]>`SELECT name FROM schema_migrations`).map((r) => r.name))
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    if (applied.has(file)) continue
    const body = await readFile(MIGRATIONS_DIR + file, 'utf8')
    await sql.begin(async (tx) => {
      await tx.unsafe(body)
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`
    })
    log(`applied ${file}`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = createSql(process.env.DATABASE_URL!)
  try {
    await migrate(sql)
  } finally {
    await sql.end()
  }
}
