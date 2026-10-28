import { dayOffset, isOverdue } from './dates'
import type { GroupBy, Priority, Task } from './types'

export interface TaskGroup {
  label: string
  tasks: Task[]
}

const PRIORITY_LABELS: [Priority | null, string][] = [
  ['high', 'High priority'],
  ['medium', 'Medium priority'],
  ['low', 'Low priority'],
  [null, 'No priority'],
]

function dueBucket(t: Task, now: Date): string {
  if (t.due === null) return 'No date'
  if (isOverdue(t.due, t.done, now)) return 'Overdue'
  const offset = dayOffset(t.due, now)
  if (offset < 0) return 'Earlier'
  if (offset === 0) return 'Today'
  return offset <= 7 ? 'Upcoming' : 'Later'
}

export function buildGroups(tasks: Task[], groupBy: GroupBy, now: Date): TaskGroup[] {
  if (groupBy === 'flat') return tasks.length ? [{ label: 'All tasks', tasks }] : []

  if (groupBy === 'priority') {
    return PRIORITY_LABELS.map(([key, label]) => ({ label, tasks: tasks.filter((t) => t.priority === key) })).filter(
      (g) => g.tasks.length > 0,
    )
  }

  const order = groupBy === 'due' ? ['Overdue', 'Today', 'Upcoming', 'Later', 'No date', 'Earlier'] : []
  const map = new Map<string, Task[]>(order.map((k) => [k, []]))
  for (const t of tasks) {
    const key = groupBy === 'due' ? dueBucket(t, now) : (t.project ?? 'No project')
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(t)
  }
  return [...map].filter(([, list]) => list.length > 0).map(([label, list]) => ({ label, tasks: list }))
}
