import { useEffect, useMemo, useRef, useState } from 'react'
import type { TaskRepository } from '../data/taskRepository'
import { toSubtasks, type Change } from '../lib/assistant'
import type { TaskDraft } from '../lib/nlu'
import type { Task, TaskPatch } from '../lib/types'
import { useLatest } from './useLatest'

export type Undo = () => void

const byCreated = (a: Task, b: Task) => a.createdAt.localeCompare(b.createdAt)

/**
 * Task list state with optimistic writes to `repo`. Every mutation returns its own undo.
 * Writes run one at a time so a create always lands before its follow-up edits.
 */
export function useTasks(repo: TaskRepository, onError: (message: string) => void) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loaded, setLoaded] = useState(false)
  const onErrorRef = useLatest(onError)
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    let live = true
    repo
      .list()
      .then((list) => {
        if (!live) return
        setTasks(list)
        setLoaded(true)
      })
      .catch(() => live && onErrorRef.current("Couldn't load your list. Try refreshing."))
    return () => {
      live = false
    }
  }, [repo, onErrorRef])

  const actions = useMemo(() => {
    const persist = (write: () => Promise<void>) => {
      queue.current = queue.current.then(write).catch(async () => {
        onErrorRef.current("Couldn't save that change, so your list was reloaded.")
        setTasks(await repo.list().catch(() => []))
      })
    }
    const insert = (task: Task) => {
      setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task].sort(byCreated))
      persist(() => repo.create(task))
    }
    const remove = (task: Task): Undo => {
      setTasks((ts) => ts.filter((t) => t.id !== task.id))
      persist(() => repo.remove(task.id))
      return () => insert(task)
    }
    const create = ({ steps, ...draft }: TaskDraft): Undo => {
      const task: Task = {
        id: crypto.randomUUID(),
        done: false,
        notes: '',
        subtasks: toSubtasks(steps),
        createdAt: new Date().toISOString(),
        ...draft,
      }
      insert(task)
      return () => remove(task)
    }
    const update = (task: Task, patch: TaskPatch): Undo => {
      const previous = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof TaskPatch]])) as TaskPatch
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, ...patch } : t)))
      persist(() => repo.update(task.id, patch))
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
      persist(() => repo.clear())
      return () => cleared.forEach(insert)
    }
    return { create, update, remove, apply, toggleSubtask, clear }
  }, [repo, onErrorRef])

  return { tasks, loaded, ...actions }
}
