import { useEffect, useMemo, useState } from 'react'
import type { TaskRepository } from '../data/taskRepository'
import type { Change } from '../lib/assistant'
import type { TaskDraft } from '../lib/nlu'
import type { Task, TaskPatch } from '../lib/types'

export type Undo = () => void

const byCreated = (a: Task, b: Task) => a.createdAt.localeCompare(b.createdAt)
const persist = (p: Promise<void>) => p.catch((err) => console.error('Task save failed', err))

/** Task list state with optimistic writes to `repo`. Every mutation returns its own undo. */
export function useTasks(repo: TaskRepository) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let live = true
    repo.list().then((list) => {
      if (!live) return
      setTasks(list)
      setLoaded(true)
    })
    return () => {
      live = false
    }
  }, [repo])

  const actions = useMemo(() => {
    const insert = (task: Task) => {
      setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task].sort(byCreated))
      persist(repo.create(task))
    }
    const remove = (task: Task): Undo => {
      setTasks((ts) => ts.filter((t) => t.id !== task.id))
      persist(repo.remove(task.id))
      return () => insert(task)
    }
    const create = (draft: TaskDraft): Undo => {
      const task: Task = {
        id: crypto.randomUUID(),
        done: false,
        notes: '',
        subtasks: [],
        createdAt: new Date().toISOString(),
        ...draft,
      }
      insert(task)
      return () => remove(task)
    }
    const update = (task: Task, patch: TaskPatch): Undo => {
      const previous = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof TaskPatch]])) as TaskPatch
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, ...patch } : t)))
      persist(repo.update(task.id, patch))
      return () => update({ ...task, ...patch }, previous)
    }
    const apply = (change: Change): Undo => {
      const { effect } = change
      if (effect.kind === 'create') return create(effect.draft)
      if (effect.kind === 'remove') return remove(effect.task)
      return update(effect.task, effect.patch)
    }
    const toggleSubtask = (task: Task, subId: string) =>
      update(task, { subtasks: task.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) })
    const clear = (): Undo => {
      let cleared: Task[] = []
      setTasks((ts) => {
        cleared = ts
        return []
      })
      persist(repo.clear())
      return () => cleared.forEach(insert)
    }
    return { create, update, remove, apply, toggleSubtask, clear }
  }, [repo])

  return { tasks, loaded, ...actions }
}
