import { addDays, toDateKey } from '../lib/dates'
import type { Task } from '../lib/types'

type SeedTask = Omit<Task, 'id' | 'createdAt' | 'due' | 'notes' | 'subtasks' | 'done'> &
  Partial<Pick<Task, 'notes' | 'subtasks' | 'done'>> & { dueIn: number | null }

const SAMPLE: SeedTask[] = [
  { title: 'Call the dentist about that chipped tooth', dueIn: -1, priority: 'high', project: 'Personal' },
  { title: 'Review Q3 budget deck before standup', dueIn: 0, priority: 'high', project: 'Work', notes: 'Flag the marketing overrun.' },
  { title: 'Pick up dry cleaning', dueIn: 0, priority: null, project: 'Home' },
  {
    title: 'Plan weekend trip',
    dueIn: 2,
    priority: 'medium',
    project: 'Personal',
    subtasks: [
      { id: 'seed-sub-1', title: 'Book cabin', done: true },
      { id: 'seed-sub-2', title: 'Pack hiking boots', done: false },
    ],
  },
  { title: 'Renew gym membership', dueIn: 5, priority: 'low', project: 'Home' },
  { title: 'Draft onboarding doc for new hire', dueIn: 9, priority: 'medium', project: 'Work' },
  { title: 'Water the office plants', dueIn: -2, priority: null, project: 'Work', done: true },
  { title: 'Submit expense report', dueIn: -3, priority: null, project: 'Work', done: true },
]

export function seedTasks(now: Date): Task[] {
  return SAMPLE.map(({ dueIn, ...t }, i) => ({
    id: crypto.randomUUID(),
    done: false,
    notes: '',
    subtasks: [],
    ...t,
    due: dueIn === null ? null : toDateKey(addDays(now, dueIn)),
    createdAt: new Date(now.getTime() + i).toISOString(),
  }))
}
