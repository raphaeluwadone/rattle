import {
  WITTY_ADD,
  WITTY_COMPLETE,
  WITTY_DELETE,
  WITTY_EDIT,
  WITTY_NOMATCH,
  WITTY_REOPEN,
  WITTY_STEPS,
  pick,
} from './copy'
import { dayOffset, isOverdue } from './dates'
import { findMatches, parseIntent, resolveChoice, titleCase, type TaskDraft } from './nlu'
import type { Subtask, Task, TaskPatch } from './types'

export type Effect =
  | { kind: 'create'; draft: TaskDraft }
  | { kind: 'update'; task: Task; patch: TaskPatch }
  | { kind: 'remove'; task: Task }

export interface Change {
  effect: Effect
  toast: string
}

type Verb = 'delete' | 'complete' | 'reopen' | 'edit' | 'addSteps'

export interface Pending {
  matches: Task[]
  verb: Verb
  act: (t: Task) => Change | null
}

export interface Reply {
  text: string
  /** Shorter line for text-to-speech, when the written reply is a list. */
  spoken?: string
  change?: Change | null
  pending?: Pending
}

const POOLS: Record<Verb, string[]> = {
  delete: WITTY_DELETE,
  complete: WITTY_COMPLETE,
  reopen: WITTY_REOPEN,
  edit: WITTY_EDIT,
  addSteps: WITTY_STEPS,
}

const itemCount = (n: number) => `${n} checklist item${n === 1 ? '' : 's'}`

export const addChange = (draft: TaskDraft): Change => ({
  effect: { kind: 'create', draft },
  toast: draft.steps.length ? `Added: ${draft.title}, with ${itemCount(draft.steps.length)}` : `Added: ${draft.title}`,
})

export const toSubtasks = (titles: string[]): Subtask[] => titles.map((title) => ({ id: crypto.randomUUID(), title, done: false }))

const addStepsChange = (t: Task, steps: string[]): Change => ({
  effect: { kind: 'update', task: t, patch: { subtasks: [...t.subtasks, ...toSubtasks(steps)] } },
  toast: steps.length === 1 ? `Added to ${t.title}: ${steps[0]}` : `Added ${itemCount(steps.length)} to ${t.title}`,
})

function onQuery(tasks: Task[], query: string, verb: Verb, act: Pending['act'], includeDone = false): Reply {
  if (!query.trim()) return { text: 'Which task do you mean?' }
  const matches = findMatches(tasks, query, { includeDone })
  if (matches.length === 0) return { text: pick(WITTY_NOMATCH) }
  if (matches.length > 1) {
    const list = matches.map((t, i) => `${i + 1}. "${t.title}"`).join('   ')
    return {
      text: `Found more than one match. Which did you mean? ${list}`,
      spoken: 'I found a few matches. Which one did you mean?',
      pending: { matches, verb, act },
    }
  }
  return { text: pick(POOLS[verb]), change: act(matches[0]) }
}

function answer(question: string, tasks: Task[], now: Date): string {
  const open = tasks.filter((t) => !t.done)
  const overdue = open.filter((t) => isOverdue(t.due, false, now))
  const today = open.filter((t) => t.due !== null && dayOffset(t.due, now) === 0)
  const titles = (list: Task[]) => list.map((t) => t.title).join(', ')
  if (/overdue/.test(question)) return overdue.length ? `Overdue: ${titles(overdue)}.` : "Nothing overdue. You're on top of it."
  if (/today/.test(question)) return today.length ? `Today: ${titles(today)}.` : 'Nothing due today. Enjoy the quiet.'
  if (/how many/.test(question)) {
    return `You've got ${open.length} open task${open.length === 1 ? '' : 's'}, ${overdue.length} of them overdue.`
  }
  return `${open.length} open, ${today.length} due today, ${overdue.length} overdue. Want details on any of those?`
}

export function respond(text: string, tasks: Task[], pending: Pending | null, now = new Date()): Reply {
  if (pending) {
    const chosen = resolveChoice(text, pending.matches)
    if (!chosen) return { text: "Still not sure which one. Let's leave it for now." }
    return { text: pick(POOLS[pending.verb]), change: pending.act(chosen) }
  }

  const intent = parseIntent(text, now)
  switch (intent.type) {
    case 'delete':
      return onQuery(tasks, intent.query, 'delete', (t) => ({ effect: { kind: 'remove', task: t }, toast: `Deleted: ${t.title}` }))
    case 'rename':
      return onQuery(tasks, intent.query, 'edit', (t) => ({
        effect: { kind: 'update', task: t, patch: { title: intent.title } },
        toast: `Renamed to: ${intent.title}`,
      }))
    case 'priority':
      return onQuery(tasks, intent.query, 'edit', (t) => ({
        effect: { kind: 'update', task: t, patch: { priority: intent.level } },
        toast: `Priority set: ${t.title} → ${intent.level}`,
      }))
    case 'due':
      return onQuery(tasks, intent.query, 'edit', (t) =>
        intent.due ? { effect: { kind: 'update', task: t, patch: { due: intent.due } }, toast: `Due date updated: ${t.title}` } : null,
      )
    case 'reopen':
      return onQuery(
        tasks,
        intent.query,
        'reopen',
        (t) => (t.done ? { effect: { kind: 'update', task: t, patch: { done: false } }, toast: `Reopened: ${t.title}` } : null),
        true,
      )
    case 'complete':
      return onQuery(tasks, intent.query, 'complete', (t) =>
        t.done ? null : { effect: { kind: 'update', task: t, patch: { done: true } }, toast: `Completed: ${t.title}` },
      )
    case 'addSteps': {
      if (findMatches(tasks, intent.query).length === 0) {
        const draft = { title: titleCase(intent.query), due: null, priority: null, project: null, steps: intent.steps }
        return { text: `No "${draft.title}" task yet, so I started one.`, change: addChange(draft) }
      }
      return onQuery(tasks, intent.query, 'addSteps', (t) => addStepsChange(t, intent.steps))
    }
    case 'ask':
      return { text: answer(intent.question, tasks, now) }
    case 'add':
      return { text: pick(WITTY_ADD), change: addChange(intent.draft) }
  }
}
