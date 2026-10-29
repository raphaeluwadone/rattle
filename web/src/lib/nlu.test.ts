import { describe, expect, it } from 'vitest'
import { respond } from './assistant'
import { findMatches, parseIntent, parseTaskDraft, resolveChoice } from './nlu'
import type { Task } from './types'

// Wednesday 2026-10-28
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

describe('parseTaskDraft', () => {
  it('pulls due date, priority and project out of the title', () => {
    expect(parseTaskDraft('remind me to call mom tomorrow, high priority, for work', NOW)).toEqual({
      title: 'Call mom',
      due: '2026-10-29',
      priority: 'high',
      project: 'Work',
    })
  })

  it('resolves weekday names to the next occurrence', () => {
    expect(parseTaskDraft('Pay rent friday', NOW).due).toBe('2026-10-30')
    expect(parseTaskDraft('Pay rent wednesday', NOW).due).toBe('2026-11-04')
    expect(parseTaskDraft('Pay rent in 3 days', NOW).due).toBe('2026-10-31')
  })

  it('reads named projects', () => {
    expect(parseTaskDraft('order tiles for the kitchen project', NOW)).toMatchObject({ title: 'Order tiles', project: 'Kitchen' })
  })

  it('keeps the lead-in when asked to', () => {
    expect(parseTaskDraft('add salt', NOW, { keepLeadIn: true }).title).toBe('Add salt')
    expect(parseTaskDraft('add salt', NOW).title).toBe('Salt')
  })
})

describe('parseIntent', () => {
  it.each([
    ['delete the dentist task', { type: 'delete', query: 'dentist task' }],
    ['mark dentist as done', { type: 'complete', query: 'dentist' }],
    ['reopen dentist', { type: 'reopen', query: 'dentist' }],
    ['make budget high priority', { type: 'priority', query: 'budget', level: 'high' }],
    ['change priority of budget to low', { type: 'priority', query: 'budget', level: 'low' }],
    ['move dentist to friday', { type: 'due', query: 'dentist', due: '2026-10-30' }],
    ['change dentist to tomorrow', { type: 'due', query: 'dentist', due: '2026-10-29' }],
    ["what's overdue", { type: 'ask' }],
    ['how many tasks do I have', { type: 'ask' }],
  ])('%s', (text, expected) => {
    expect(parseIntent(text, NOW)).toMatchObject(expected)
  })

  it('keeps the casing of a new title on rename', () => {
    expect(parseIntent('rename dentist to Call Dr. Patel', NOW)).toEqual({
      type: 'rename',
      query: 'dentist',
      title: 'Call Dr. Patel',
    })
  })

  it('treats "remind me" as an add even when it says done', () => {
    expect(parseIntent('remind me to get the car done', NOW).type).toBe('add')
  })
})

describe('findMatches / resolveChoice', () => {
  const tasks = [task('Call the dentist'), task('Call mom'), task('Buy milk', { done: true })]

  it('matches on meaningful words and skips done tasks by default', () => {
    expect(findMatches(tasks, 'call').map((t) => t.title)).toEqual(['Call the dentist', 'Call mom'])
    expect(findMatches(tasks, 'milk')).toEqual([])
    expect(findMatches(tasks, 'milk', { includeDone: true })).toHaveLength(1)
    expect(findMatches(tasks, 'the task')).toEqual([])
  })

  it('falls back to near-miss words when nothing matches exactly', () => {
    const more = [...tasks, task('Order groceries'), task("Book doctor's appointment")]
    expect(findMatches(more, 'the dentists').map((t) => t.title)).toEqual(['Call the dentist'])
    expect(findMatches(more, 'grocerys').map((t) => t.title)).toEqual(['Order groceries'])
    expect(findMatches(more, 'doctors appointment').map((t) => t.title)).toEqual(["Book doctor's appointment"])
    expect(findMatches(more, 'calm')).toEqual([])
  })

  it('picks by number, ordinal or word', () => {
    const matches = tasks.slice(0, 2)
    expect(resolveChoice('2', matches)?.title).toBe('Call mom')
    expect(resolveChoice('the first one', matches)?.title).toBe('Call the dentist')
    expect(resolveChoice('nope', matches)).toBeNull()
  })
})

describe('respond', () => {
  const tasks = [task('Call the dentist'), task('Call mom'), task('Review budget', { priority: 'low' })]

  it('adds unmatched utterances as tasks', () => {
    const reply = respond('buy oat milk tomorrow', tasks, null, NOW)
    expect(reply.change?.effect).toEqual({
      kind: 'create',
      draft: { title: 'Buy oat milk', due: '2026-10-29', priority: null, project: null },
    })
    expect(reply.change?.toast).toBe('Added: Buy oat milk')
  })

  it('applies to a single match directly', () => {
    const reply = respond('make budget high priority', tasks, null, NOW)
    expect(reply.change?.effect).toMatchObject({ kind: 'update', task: { title: 'Review budget' }, patch: { priority: 'high' } })
  })

  it('asks which one when several tasks match, then acts on the choice', () => {
    const first = respond('delete call', tasks, null, NOW)
    expect(first.change).toBeUndefined()
    expect(first.pending?.matches).toHaveLength(2)
    expect(first.text).toContain('1. "Call the dentist"')

    const second = respond('2', tasks, first.pending!, NOW)
    expect(second.change?.effect).toMatchObject({ kind: 'remove', task: { title: 'Call mom' } })
  })

  it('says so when nothing matches', () => {
    const reply = respond('delete the gym thing', tasks, null, NOW)
    expect(reply.change).toBeUndefined()
    expect(reply.pending).toBeUndefined()
  })

  it('answers list questions', () => {
    const list = [task('Late one', { due: '2026-10-27' }), task('Now one', { due: '2026-10-28' })]
    expect(respond("what's overdue", list, null, NOW).text).toBe('Overdue: Late one.')
    expect(respond('what is due today', list, null, NOW).text).toBe('Today: Now one.')
    expect(respond('how many tasks', list, null, NOW).text).toBe("You've got 2 open tasks, 1 of them overdue.")
  })
})
