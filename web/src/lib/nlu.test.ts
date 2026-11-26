import { describe, expect, it } from 'vitest'
import type { AgendaEvent } from './agenda'
import { respond, type Context } from './assistant'
import { findMatches, parseIntent, parseTaskDraft, resolveChoice, splitList } from './nlu'
import type { PrItem } from './prs'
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
      steps: [],
    })
  })

  it('resolves weekday names to the next occurrence', () => {
    expect(parseTaskDraft('Pay rent friday', NOW).due).toBe('2026-10-30')
    expect(parseTaskDraft('Pay rent wednesday', NOW).due).toBe('2026-11-04')
    expect(parseTaskDraft('Pay rent in 3 days', NOW).due).toBe('2026-10-31')
  })

  it('drops the preposition in front of the date', () => {
    expect(parseTaskDraft('remind me to buy a jersey for Sunday, high priority', NOW)).toMatchObject({
      title: 'Buy a jersey',
      due: '2026-11-01',
      priority: 'high',
    })
    expect(parseTaskDraft('submit the report by friday', NOW).title).toBe('Submit the report')
    expect(parseTaskDraft('dentist on next tuesday', NOW)).toMatchObject({ title: 'Dentist', due: '2026-11-10' })
    expect(parseTaskDraft('pack for the trip tomorrow', NOW).title).toBe('Pack for the trip')
  })

  it('reads named projects', () => {
    expect(parseTaskDraft('order tiles for the kitchen project', NOW)).toMatchObject({ title: 'Order tiles', project: 'Kitchen' })
  })

  it('keeps the lead-in when asked to', () => {
    expect(parseTaskDraft('add salt', NOW, { keepLeadIn: true }).title).toBe('Add salt')
    expect(parseTaskDraft('add salt', NOW).title).toBe('Salt')
  })
})

describe('checklists', () => {
  it('splits spoken lists on "and" and "then" as well as commas', () => {
    expect(splitList('passport charger and socks')).toEqual(['Passport charger', 'Socks'])
    expect(splitList('plug it in, install drivers, and then print a test page.')).toEqual([
      'Plug it in',
      'Install drivers',
      'Print a test page',
    ])
  })

  it('reads "with steps" when creating a task', () => {
    expect(parseTaskDraft('remind me to pack for the trip with steps passport and charger and socks', NOW)).toMatchObject({
      title: 'Pack for the trip',
      steps: ['Passport', 'Charger', 'Socks'],
    })
    expect(parseTaskDraft('set up the printer with a checklist of plug it in then install drivers', NOW).steps).toEqual([
      'Plug it in',
      'Install drivers',
    ])
  })

  it('still picks out the due date and priority around the list', () => {
    expect(parseTaskDraft('pack for the trip tomorrow with items passport and socks, high priority', NOW)).toEqual({
      title: 'Pack for the trip',
      due: '2026-10-29',
      priority: 'high',
      project: null,
      steps: ['Passport', 'Socks'],
    })
  })

  it('reads a typed list after a colon', () => {
    expect(parseTaskDraft('Groceries: eggs, bread, milk', NOW, { keepLeadIn: true })).toMatchObject({
      title: 'Groceries',
      steps: ['Eggs', 'Bread', 'Milk'],
    })
  })

  it('leaves ordinary titles alone', () => {
    expect(parseTaskDraft('meet with Sam and Alex', NOW)).toMatchObject({ title: 'Meet with Sam and Alex', steps: [] })
    expect(parseTaskDraft('Todo: buy bread and milk', NOW, { keepLeadIn: true }).steps).toEqual([])
  })

  it.each([
    ['add eggs and bread to the shopping list', { query: 'shopping', steps: ['Eggs', 'Bread'] }],
    ['add milk to groceries', { query: 'groceries', steps: ['Milk'] }],
    ['add a step to the printer task: test print', { query: 'printer', steps: ['Test print'] }],
    ['add items to the trip list sunscreen and a hat', { query: 'trip', steps: ['Sunscreen', 'Hat'] }],
  ])('%s', (text, expected) => {
    expect(parseIntent(text, NOW)).toEqual({ type: 'addSteps', ...expected })
  })

  it.each(['add a task to call mom', 'add a reminder to call the bank', 'add milk to my list', 'add call mom to my to do list', 'add the dentist to friday'])(
    '%s is a new task',
    (text) => {
      expect(parseIntent(text, NOW).type).toBe('add')
    },
  )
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
      draft: { title: 'Buy oat milk', due: '2026-10-29', priority: null, project: null, steps: [] },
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

  it('adds checklist items to a matching task', () => {
    const list = [task('Shopping', { subtasks: [{ id: 's1', title: 'Eggs', done: true }] })]
    const reply = respond('add bread and milk to the shopping list', list, null, NOW)
    expect(reply.change?.effect).toMatchObject({
      kind: 'update',
      patch: { subtasks: [{ title: 'Eggs', done: true }, { title: 'Bread', done: false }, { title: 'Milk', done: false }] },
    })
    expect(reply.change?.toast).toBe('Added 2 checklist items to Shopping')
  })

  it('starts the list when there is no task to add to', () => {
    const reply = respond('add bread to groceries', tasks, null, NOW)
    expect(reply.change?.effect).toMatchObject({ kind: 'create', draft: { title: 'Groceries', steps: ['Bread'] } })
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

describe('PR and calendar questions', () => {
  const pr = (id: string, extra: Partial<PrItem> = {}): PrItem => ({
    id,
    repo: 'acme/web',
    number: 7,
    title: id,
    url: 'https://github.com/acme/web/pull/7',
    status: 'failed',
    section: 'needs',
    role: 'author',
    reason: '',
    unreadCount: 0,
    latestEventId: 0,
    lastActivityAt: '2026-10-28T09:00:00.000Z',
    snoozed: false,
    ...extra,
  })
  const at = (day: number, h: number) => new Date(2026, 9, day, h, 0).toISOString()
  const event = (title: string, start: string, end: string, allDay = false): AgendaEvent => ({
    id: title,
    title,
    start,
    end,
    allDay,
    location: null,
    url: null,
    meetUrl: null,
  })
  const connected = (events: AgendaEvent[]): Context => ({ prs: [], calendar: { status: 'connected', events } })

  it('recognises questions about PRs and the calendar, and leaves commands alone', () => {
    expect(parseIntent('which PRs need me?', NOW).type).toBe('askPrs')
    expect(parseIntent('do I have any pull requests to review', NOW).type).toBe('askPrs')
    expect(parseIntent("what's on my calendar tomorrow", NOW)).toEqual({ type: 'askCalendar', day: '2026-10-29' })
    expect(parseIntent('any meetings today?', NOW)).toEqual({ type: 'askCalendar', day: '2026-10-28' })
    expect(parseIntent('review the PR template', NOW).type).toBe('add')
    expect(parseIntent('what is overdue', NOW).type).toBe('ask')
  })

  it('turns "add X to my calendar" into a task instead of a list called Calendar', () => {
    const intent = parseIntent('add dentist appointment to my calendar friday', NOW)
    expect(intent).toMatchObject({ type: 'addToCalendar', draft: { title: 'Dentist appointment', due: '2026-10-30' } })
    const reply = respond('put lunch with Tolu on my calendar', [], null, NOW)
    expect(reply.text).toMatch(/can't add to it/)
    expect(reply.change?.effect).toMatchObject({ kind: 'create', draft: { title: 'Lunch with Tolu' } })
  })

  it('lists the PRs that need you, most urgent first, and mentions the rest', () => {
    const prs = [pr('Fix login'), pr('Bump deps', { status: 'review' }), pr('Docs', { section: 'waiting', status: 'waiting' })]
    const reply = respond('which PRs need me', [], null, NOW, { prs, calendar: { status: null, events: [] } })
    expect(reply.text).toBe('2 PRs need you. Fix login (acme/web#7): checks failing; Bump deps (acme/web#7): review requested.')
    expect(reply.spoken).toBe('2 PRs need you. First up: Fix login, checks failing.')
    expect(respond('any PRs?', [], null, NOW).text).toBe('No pull requests need you right now.')
  })

  it("reads the rest of today's calendar, skipping what's already over", () => {
    const ctx = connected([
      event('Standup', at(28, 9), at(28, 9)),
      event('Design review', at(28, 14), at(28, 15)),
      event('Offsite', '2026-10-28', '2026-10-29', true),
    ])
    const reply = respond("what's on my calendar today", [], null, NOW, ctx)
    expect(reply.text).toMatch(/^2 things left on your calendar today\. Offsite \(all day\); .*Design review\.$/)
  })

  it('says when the calendar is empty, unconnected, or out of reach', () => {
    expect(respond('any meetings tomorrow', [], null, NOW, connected([])).text).toBe('Nothing on your calendar tomorrow.')
    expect(respond("what's on my calendar", [], null, NOW).text).toMatch(/isn't connected/)
    expect(respond("what's on my calendar next week", [], null, NOW, connected([])).text).toMatch(/next week/)
  })
})
