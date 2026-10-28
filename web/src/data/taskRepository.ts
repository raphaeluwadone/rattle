import type { Task, TaskPatch } from '../lib/types'
import { seedTasks } from './seed'

/** Persistence seam: pass 2 swaps the localStorage implementation for an API client. */
export interface TaskRepository {
  list(): Promise<Task[]>
  create(task: Task): Promise<void>
  update(id: string, patch: TaskPatch): Promise<void>
  remove(id: string): Promise<void>
  clear(): Promise<void>
}

const KEY = 'rattle.tasks.v1'

export function createLocalTaskRepository(storage: Storage = window.localStorage): TaskRepository {
  const read = (): Task[] | null => {
    try {
      const raw = storage.getItem(KEY)
      return raw ? (JSON.parse(raw) as Task[]) : null
    } catch {
      return null
    }
  }
  const write = (tasks: Task[]) => {
    try {
      storage.setItem(KEY, JSON.stringify(tasks))
    } catch (err) {
      console.error('Could not save tasks', err)
    }
  }
  const all = () => read() ?? []

  return {
    async list() {
      let tasks = read()
      if (tasks === null) {
        tasks = seedTasks(new Date())
        write(tasks)
      }
      return [...tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },
    async create(task) {
      write([...all().filter((t) => t.id !== task.id), task])
    },
    async update(id, patch) {
      write(all().map((t) => (t.id === id ? { ...t, ...patch } : t)))
    },
    async remove(id) {
      write(all().filter((t) => t.id !== id))
    },
    async clear() {
      write([])
    },
  }
}
