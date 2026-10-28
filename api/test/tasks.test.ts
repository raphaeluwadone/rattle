import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { setupApp } from './helpers.ts'

const { client } = setupApp()

let ada: ReturnType<typeof client>
let bob: ReturnType<typeof client>

beforeEach(async () => {
  ada = client()
  bob = client()
  await ada.post('/api/auth/signup', { email: 'ada@example.com', password: 'correct horse' })
  await bob.post('/api/auth/signup', { email: 'bob@example.com', password: 'correct horse' })
})

const newTask = (extra = {}) => ({ id: randomUUID(), title: 'Call mom', ...extra })

describe('tasks', () => {
  it('requires a session', async () => {
    expect((await client().get('/api/tasks')).status).toBe(401)
  })

  it('creates with defaults and lists in creation order', async () => {
    const first = newTask({ createdAt: '2026-10-01T09:00:00.000Z', due: '2026-10-30', priority: 'high' })
    const second = newTask({ title: 'Buy milk', createdAt: '2026-10-02T09:00:00.000Z' })
    const created = await ada.post('/api/tasks', second)
    expect(created.status).toBe(201)
    expect(created.body.task).toEqual({
      id: second.id,
      title: 'Buy milk',
      done: false,
      due: null,
      priority: null,
      project: null,
      notes: '',
      subtasks: [],
      createdAt: '2026-10-02T09:00:00.000Z',
    })
    await ada.post('/api/tasks', first)
    const list = await ada.get('/api/tasks')
    expect(list.body.tasks.map((t: { title: string }) => t.title)).toEqual(['Call mom', 'Buy milk'])
    expect(list.body.tasks[0].due).toBe('2026-10-30')
  })

  it('patches only the given fields', async () => {
    const t = newTask({ subtasks: [{ id: 's1', title: 'Dial', done: false }] })
    await ada.post('/api/tasks', t)
    const res = await ada.patch(`/api/tasks/${t.id}`, { done: true, subtasks: [{ id: 's1', title: 'Dial', done: true }] })
    expect(res.body.task).toMatchObject({ title: 'Call mom', done: true, subtasks: [{ id: 's1', done: true }] })
    expect((await ada.patch(`/api/tasks/${t.id}`, { due: null })).body.task.due).toBeNull()
  })

  it('rejects invalid patches', async () => {
    const t = newTask()
    await ada.post('/api/tasks', t)
    expect((await ada.patch(`/api/tasks/${t.id}`, { priority: 'urgent' })).status).toBe(400)
    expect((await ada.patch(`/api/tasks/${t.id}`, { userId: 'x' })).status).toBe(400)
    expect((await ada.patch(`/api/tasks/${t.id}`, {})).status).toBe(400)
    expect((await ada.patch(`/api/tasks/${t.id}`, { title: '   ' })).status).toBe(400)
  })

  it('re-creating a deleted task restores it (undo)', async () => {
    const t = newTask({ createdAt: '2026-10-01T09:00:00.000Z' })
    await ada.post('/api/tasks', t)
    expect((await ada.del(`/api/tasks/${t.id}`)).status).toBe(204)
    expect((await ada.get('/api/tasks')).body.tasks).toHaveLength(0)
    expect((await ada.post('/api/tasks', t)).status).toBe(201)
    expect((await ada.get('/api/tasks')).body.tasks[0].createdAt).toBe('2026-10-01T09:00:00.000Z')
  })

  it('clears all of one user’s tasks', async () => {
    await ada.post('/api/tasks', newTask())
    await bob.post('/api/tasks', newTask())
    await ada.del('/api/tasks')
    expect((await ada.get('/api/tasks')).body.tasks).toHaveLength(0)
    expect((await bob.get('/api/tasks')).body.tasks).toHaveLength(1)
  })

  describe('isolation between users', () => {
    it("can't read, edit, delete or overwrite someone else's task", async () => {
      const t = newTask()
      await ada.post('/api/tasks', t)

      expect((await bob.get('/api/tasks')).body.tasks).toHaveLength(0)
      expect((await bob.patch(`/api/tasks/${t.id}`, { title: 'Hacked' })).status).toBe(404)
      await bob.del(`/api/tasks/${t.id}`)
      expect((await bob.post('/api/tasks', { ...t, title: 'Hacked' })).status).toBe(409)

      const [task] = (await ada.get('/api/tasks')).body.tasks
      expect(task.title).toBe('Call mom')
    })
  })
})
