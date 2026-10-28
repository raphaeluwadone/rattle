import { describe, expect, it } from 'vitest'
import { buildGroups } from './grouping'
import type { Task } from './types'

const NOW = new Date(2026, 9, 28, 10, 0)

const task = (title: string, extra: Partial<Task> = {}): Task => ({
  id: title,
  title,
  done: false,
  due: null,
  priority: null,
  project: null,
  notes: '',
  subtasks: [],
  createdAt: '2026-10-01T00:00:00.000Z',
  ...extra,
})

const shape = (groups: ReturnType<typeof buildGroups>) => groups.map((g) => [g.label, g.tasks.map((t) => t.title)])

describe('buildGroups', () => {
  const tasks = [
    task('late', { due: '2026-10-26', priority: 'high', project: 'Work' }),
    task('late but done', { due: '2026-10-26', done: true }),
    task('today', { due: '2026-10-28', project: 'Home' }),
    task('soon', { due: '2026-11-04', priority: 'low', project: 'Work' }),
    task('later', { due: '2026-11-05' }),
    task('whenever'),
  ]

  it('buckets by due date in a fixed order', () => {
    expect(shape(buildGroups(tasks, 'due', NOW))).toEqual([
      ['Overdue', ['late']],
      ['Today', ['today']],
      ['Upcoming', ['soon']],
      ['Later', ['later']],
      ['No date', ['whenever']],
      ['Earlier', ['late but done']],
    ])
  })

  it('groups by project in first-seen order', () => {
    expect(shape(buildGroups(tasks, 'project', NOW)).map(([label]) => label)).toEqual(['Work', 'No project', 'Home'])
  })

  it('groups by priority and drops empty groups', () => {
    expect(shape(buildGroups(tasks, 'priority', NOW)).map(([label]) => label)).toEqual([
      'High priority',
      'Low priority',
      'No priority',
    ])
  })

  it('returns nothing for an empty list', () => {
    expect(buildGroups([], 'flat', NOW)).toEqual([])
  })
})
