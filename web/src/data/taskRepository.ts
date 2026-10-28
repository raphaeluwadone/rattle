import type { Task, TaskPatch } from '../lib/types'
import { api } from './api'

export interface TaskRepository {
  list(): Promise<Task[]>
  create(task: Task): Promise<void>
  update(id: string, patch: TaskPatch): Promise<void>
  remove(id: string): Promise<void>
  clear(): Promise<void>
}

export const apiTaskRepository: TaskRepository = {
  list: () => api<{ tasks: Task[] }>('/tasks').then((r) => r.tasks),
  create: async (task) => {
    await api('/tasks', { method: 'POST', body: task })
  },
  update: async (id, patch) => {
    await api(`/tasks/${id}`, { method: 'PATCH', body: patch })
  },
  remove: (id) => api(`/tasks/${id}`, { method: 'DELETE' }),
  clear: () => api('/tasks', { method: 'DELETE' }),
}
