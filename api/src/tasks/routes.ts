import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireUser } from '../auth/routes.ts'
import { parseJson } from '../lib/http.ts'
import type { AppEnv, Deps } from '../types.ts'

const subtask = z.object({ id: z.string().min(1).max(64), title: z.string().min(1).max(500), done: z.boolean() })

const fields = {
  title: z.string().trim().min(1).max(500),
  done: z.boolean(),
  due: z.iso.date().nullable(),
  priority: z.enum(['high', 'medium', 'low']).nullable(),
  project: z.string().trim().min(1).max(100).nullable(),
  notes: z.string().max(5000),
  subtasks: z.array(subtask).max(50),
}

const createSchema = z.object({
  // Client-generated so optimistic adds and undo-after-delete keep the same id.
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }).optional(),
  title: fields.title,
  done: fields.done.default(false),
  due: fields.due.default(null),
  priority: fields.priority.default(null),
  project: fields.project.default(null),
  notes: fields.notes.default(''),
  subtasks: fields.subtasks.default([]),
})

const patchSchema = z
  .object(fields)
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Nothing to update')

interface TaskRow {
  id: string
  title: string
  done: boolean
  due: string | null
  priority: 'high' | 'medium' | 'low' | null
  project: string | null
  notes: string
  subtasks: z.infer<typeof subtask>[]
  jira_key: string | null
  created_at: Date
}

const toTask = (r: TaskRow) => ({
  id: r.id,
  title: r.title,
  done: r.done,
  due: r.due,
  priority: r.priority,
  project: r.project,
  notes: r.notes,
  subtasks: r.subtasks,
  ...(r.jira_key ? { jiraKey: r.jira_key } : {}),
  createdAt: r.created_at.toISOString(),
})

const idParam = (raw: string) => {
  const parsed = z.uuid().safeParse(raw)
  if (!parsed.success) throw new HTTPException(404, { message: 'Task not found' })
  return parsed.data
}

export function taskRoutes(deps: Deps) {
  const { sql } = deps
  const columns = sql`id, title, done, due, priority, project, notes, subtasks, jira_key, created_at`

  return new Hono<AppEnv>()
    .use(requireUser(deps))

    .get('/', async (c) => {
      const rows = await sql<TaskRow[]>`
        SELECT ${columns} FROM tasks WHERE user_id = ${c.get('user').id} ORDER BY created_at, id`
      return c.json({ tasks: rows.map(toTask) })
    })

    // Upsert so a retried create, or an undo that re-creates a deleted task, is idempotent.
    .post('/', async (c) => {
      const t = await parseJson(c, createSchema)
      const userId = c.get('user').id
      const [row] = await sql<TaskRow[]>`
        INSERT INTO tasks (id, user_id, title, done, due, priority, project, notes, subtasks, created_at)
        VALUES (${t.id}, ${userId}, ${t.title}, ${t.done}, ${t.due}, ${t.priority}, ${t.project}, ${t.notes},
                ${sql.json(t.subtasks)}, ${t.createdAt ?? new Date().toISOString()})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title, done = EXCLUDED.done, due = EXCLUDED.due, priority = EXCLUDED.priority,
          project = EXCLUDED.project, notes = EXCLUDED.notes, subtasks = EXCLUDED.subtasks, updated_at = now()
        WHERE tasks.user_id = EXCLUDED.user_id
        RETURNING ${columns}`
      if (!row) throw new HTTPException(409, { message: 'Task id already in use' })
      return c.json({ task: toTask(row) }, 201)
    })

    .patch('/:id', async (c) => {
      const id = idParam(c.req.param('id'))
      const patch = await parseJson(c, patchSchema)
      const { subtasks, ...rest } = patch
      const update = { ...rest, ...(subtasks ? { subtasks: sql.json(subtasks) } : {}), updated_at: new Date() }
      const [row] = await sql<TaskRow[]>`
        UPDATE tasks SET ${sql(update)}
        WHERE id = ${id} AND user_id = ${c.get('user').id}
        RETURNING ${columns}`
      if (!row) throw new HTTPException(404, { message: 'Task not found' })
      return c.json({ task: toTask(row) })
    })

    .delete('/:id', async (c) => {
      await sql`DELETE FROM tasks WHERE id = ${idParam(c.req.param('id'))} AND user_id = ${c.get('user').id}`
      return c.body(null, 204)
    })

    .delete('/', async (c) => {
      await sql`DELETE FROM tasks WHERE user_id = ${c.get('user').id}`
      return c.body(null, 204)
    })
}
