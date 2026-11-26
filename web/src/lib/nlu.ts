import { addDays, toDateKey } from './dates'
import type { Priority, Task } from './types'

const STOPWORDS = new Set([
  'a', 'an', 'the', 'to', 'for', 'of', 'my', 'me', 'i', 'and', 'is', 'on', 'at', 'in', 'by', 'do', 'done',
  'that', 'this', 'task', 'tasks', 'please', 'item', 'it', 'with', 'from', 'about',
])
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DUE_TARGET = `today|tomorrow|next week|${DAY_NAMES.join('|')}`

export interface TaskDraft {
  title: string
  due: string | null
  priority: Priority | null
  project: string | null
  /** Checklist items. */
  steps: string[]
}

export type Intent =
  | { type: 'add'; draft: TaskDraft }
  | { type: 'delete'; query: string }
  | { type: 'rename'; query: string; title: string }
  | { type: 'priority'; query: string; level: Priority }
  | { type: 'due'; query: string; due: string | null }
  | { type: 'reopen'; query: string }
  | { type: 'complete'; query: string }
  | { type: 'ask'; question: string }
  | { type: 'askPrs' }
  /** `day` is a local date key; today unless the question names another day. */
  | { type: 'askCalendar'; day: string }
  /** Rattle can't write to the calendar, so this becomes a task instead. */
  | { type: 'addToCalendar'; draft: TaskDraft }
  | { type: 'addSteps'; query: string; steps: string[] }

export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const stripPunct = (s: string) => s.replace(/[.!?]+$/, '').trim()
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Found<T> {
  value: T
  matched: string
}

export function parseDue(text: string, now: Date): Found<string> | null {
  const lower = text.toLowerCase()
  const patterns: [RegExp, (m: RegExpMatchArray) => Date][] = [
    [/\btoday\b/, () => now],
    [/\btonight\b/, () => now],
    [/\btomorrow\b/, () => addDays(now, 1)],
    [/\bnext week\b/, () => addDays(now, 7)],
    [/\bthis weekend\b/, () => addDays(now, (6 - now.getDay() + 7) % 7)],
    [/\bin (\d+) days?\b/, (m) => addDays(now, parseInt(m[1], 10))],
  ]
  for (const [re, fn] of patterns) {
    const m = lower.match(re)
    if (m) return { value: toDateKey(fn(m)), matched: m[0] }
  }
  for (let i = 0; i < DAY_NAMES.length; i++) {
    const m = lower.match(new RegExp(`\\b(next )?${DAY_NAMES[i]}\\b`))
    if (m) {
      let diff = (i - now.getDay() + 7) % 7
      if (diff === 0 || m[1]) diff += 7
      return { value: toDateKey(addDays(now, diff)), matched: m[0] }
    }
  }
  return null
}

export function parsePriority(text: string): Found<Priority> | null {
  const lower = text.toLowerCase()
  let m = lower.match(/\b(urgent|asap|high priority)\b/)
  if (m) return { value: 'high', matched: m[0] }
  m = lower.match(/\b(low priority|whenever|someday)\b/)
  if (m) return { value: 'low', matched: m[0] }
  m = lower.match(/\bmedium priority\b/)
  if (m) return { value: 'medium', matched: m[0] }
  return null
}

export function parseProject(text: string): Found<string> | null {
  const lower = text.toLowerCase()
  let m = lower.match(/for (?:the )?([a-z0-9&\- ]+?) project\b/)
  if (m) return { value: titleCase(m[1].trim()), matched: m[0] }
  m = lower.match(/\b(at work|for work)\b/)
  if (m) return { value: 'Work', matched: m[0] }
  m = lower.match(/\b(at home|for home)\b/)
  if (m) return { value: 'Home', matched: m[0] }
  if (/\bpersonal\b/.test(lower)) return { value: 'Personal', matched: 'personal' }
  return null
}

const MAX_STEPS = 20
const STEPS_INTRO = /\s+(?:with|including)\s+(?:the\s+)?(?:steps?|items?|subtasks?|(?:a\s+)?checklist(?:\s+of)?)\s*:?\s+/i

/** Splits "eggs, bread and then milk" into items. Speech rarely adds commas, so "and" and "then" split too. */
export function splitList(text: string): string[] {
  return stripPunct(text)
    .split(/\s*[,;]\s*(?:and then\s+|and\s+|then\s+)?|\s+and then\s+|\s+then\s+|\s+and\s+/i)
    .map((s) => stripPunct(s.replace(/^(?:also\s+|next\s+|finally\s+)?(?:an?\s+|some\s+)?/i, '')))
    .filter(Boolean)
    .slice(0, MAX_STEPS)
    .map(titleCase)
}

const NOT_A_LIST = /^(?:to[- ]?do|reminder|note|task)$/i

/** "Pack for the trip with steps passport and socks", or typed as "Pack for the trip: passport, socks". */
function splitSteps(text: string): { head: string; steps: string[] } {
  const m = text.match(STEPS_INTRO) ?? text.match(/\s*:\s+(?=\S+.*(?:,|\s(?:and|then)\s))/i)
  if (m?.index === undefined || NOT_A_LIST.test(text.slice(0, m.index))) return { head: text, steps: [] }
  const steps = splitList(text.slice(m.index + m[0].length))
  return steps.length ? { head: text.slice(0, m.index), steps } : { head: text, steps: [] }
}

const LEAD_IN =
  /^(please\s+)?(can you\s+)?(add\s+)?(remind me to|i need to|i've got to|i gotta|don't forget to|dont forget to|todo:?|add a task to|add task|add)\s+/i

/** Pulls due date, priority and project phrases out of free text and returns what's left as the title. */
export function parseTaskDraft(raw: string, now: Date, { keepLeadIn = false } = {}): TaskDraft {
  let text = stripPunct(raw)
  const due = parseDue(text, now)
  if (due) text = text.replace(new RegExp(`\\b(?:(?:due|for|on|by|before|until)\\s+)?${escapeRe(due.matched)}\\b`, 'i'), '')
  const priority = parsePriority(text)
  if (priority) text = text.replace(new RegExp(escapeRe(priority.matched), 'i'), '')
  const project = parseProject(text)
  if (project) text = text.replace(new RegExp(escapeRe(project.matched), 'i'), '')
  if (!keepLeadIn) text = text.replace(LEAD_IN, '')
  const { head, steps } = splitSteps(
    text
      .replace(/(\s*,)+/g, ',')
      .replace(/^[\s,]+|[\s,]+$/g, '')
      .replace(/\s+/g, ' '),
  )
  text = stripPunct(head.replace(/[\s,:]+$/, ''))
  if (!text) text = stripPunct(raw)
  return {
    title: titleCase(text),
    due: due?.value ?? null,
    priority: priority?.value ?? null,
    project: project?.value ?? null,
    steps,
  }
}

// "add a step to the printer task: test print"
const ADD_STEPS_TO =
  /^(?:please\s+)?add\s+(?:a\s+|another\s+|some\s+)?(?:steps?|items?|subtasks?)\s+to\s+(?:the\s+|my\s+)?(.+?)\s+(?:task|list|checklist)\s*:?\s+(.+)$/i
// "add eggs and bread to the shopping list"
const ADD_TO = /^(?:please\s+)?add\s+(.+?)\s+to\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:task|list|checklist))?[.!?]*$/i
const NOT_A_STEP = /^(?:an?\s+|the\s+)?(?:task|todo|to-do|reminder|note)$/i
const GENERIC_LIST = /^(?:to[- ]?dos?|tasks?)?\s*(?:list)?$/i

const QUESTION = /^(?:(?:hey|ok|so|and)\s+)?(?:what|what's|whats|which|any|anything|do i have|have i got|show|list|how many|is there|are there|tell me)\b/
const PR_WORDS = /\b(?:prs?|pull requests?|reviews?|code reviews?|mergewatch)\b/
const CALENDAR_WORDS = /\b(?:calendar|schedule|agenda|meetings?|events?)\b/
// "add the dentist to my calendar", "put lunch with Tolu on my calendar tomorrow"
const TO_CALENDAR = /^(?:please\s+)?(?:add|put|schedule|book)\s+(.+?)\s+(?:to|on|in|into)\s+(?:my\s+|the\s+)?calendar\b(.*)$/i

export function parseIntent(text: string, now: Date): Intent {
  const lower = text.toLowerCase()
  let m: RegExpMatchArray | null

  // Questions and calendar requests come first: "cancel", "add" and "done" inside them aren't commands.
  if (QUESTION.test(lower) && PR_WORDS.test(lower)) return { type: 'askPrs' }
  if (QUESTION.test(lower) && CALENDAR_WORDS.test(lower)) {
    return { type: 'askCalendar', day: parseDue(lower, now)?.value ?? toDateKey(now) }
  }
  if ((m = text.trim().match(TO_CALENDAR))) {
    return { type: 'addToCalendar', draft: parseTaskDraft(`${m[1]}${m[2]}`, now) }
  }

  if (/\b(delete|remove|get rid of|cancel)\b/.test(lower)) {
    return { type: 'delete', query: lower.replace(/^.*?(delete|remove|get rid of|cancel)\s+(the\s+)?(task\s+)?(to\s+)?/, '') }
  }
  if ((m = text.trim().match(ADD_STEPS_TO))) {
    return { type: 'addSteps', query: m[1].toLowerCase(), steps: splitList(m[2]) }
  }
  if ((m = text.trim().match(ADD_TO)) && !NOT_A_STEP.test(m[1]) && !GENERIC_LIST.test(m[2]) && !parseDue(m[2], now)) {
    return { type: 'addSteps', query: m[2].toLowerCase(), steps: splitList(m[1]) }
  }
  // Checked before rename, which would otherwise swallow "change priority of X to high" and "change X to friday".
  if ((m = lower.match(/priority of (.+?) to (high|medium|low)/)) || (m = lower.match(/make (.+?) (high|medium|low) priority/))) {
    return { type: 'priority', query: m[1], level: m[2] as Priority }
  }
  if ((m = lower.match(new RegExp(`\\b(?:move|change|set)\\s+(.+?)\\s+(?:due date\\s+)?to\\s+(${DUE_TARGET})[.!?]*$`)))) {
    return { type: 'due', query: m[1], due: parseDue(m[2], now)?.value ?? null }
  }
  if ((m = text.trim().match(/^(?:rename|edit|change)\s+(.+?)\s+to\s+(.+)$/i))) {
    return { type: 'rename', query: m[1].toLowerCase(), title: titleCase(stripPunct(m[2])) }
  }
  if (/\b(reopen|not done|undo complete|wasn't done|isn't done)\b/.test(lower)) {
    return { type: 'reopen', query: lower.replace(/^.*?(reopen|not done|undo complete)\s+/, '') }
  }
  if (
    /\b(done|complete|finished|check off|checked off|mark .* off)\b/.test(lower) &&
    !/\b(remind|add|don't forget|dont forget|need to)\b/.test(lower)
  ) {
    const q = lower.replace(/^.*?(mark|check off|finish|complete)\s+/, '').replace(/\s+(as\s+)?(done|complete|finished|off)\b.*/, '')
    return { type: 'complete', query: q || lower }
  }
  if (/^(what|show|list|how many|do i have)\b/.test(lower)) return { type: 'ask', question: lower }

  return { type: 'add', draft: parseTaskDraft(text, now) }
}

export function findMatches(tasks: Task[], query: string, { includeDone = false } = {}): Task[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
  if (words.length === 0) return []
  const candidates = tasks.filter((t) => includeDone || !t.done)
  const exact = candidates.filter((t) => words.some((w) => t.title.toLowerCase().includes(w)))
  if (exact.length > 0) return exact
  // Speech mishears plurals, possessives and spellings, so fall back to near-miss words.
  return candidates.filter((t) => {
    const titleWords = t.title.toLowerCase().split(/[^a-z0-9']+/)
    return words.some((w) => titleWords.some((tw) => isNearMiss(w, tw)))
  })
}

function isNearMiss(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length)
  if (shorter < 5) return false
  return editDistance(a, b) <= (shorter >= 7 ? 2 : 1)
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return prev[b.length]
}

const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4 }

/** Picks one of `matches` from a reply like "2", "the second one" or a word from the title. */
export function resolveChoice(reply: string, matches: Task[]): Task | null {
  const lower = reply.toLowerCase().trim()
  const num = lower.match(/^(\d+)/) ?? lower.match(/\b(first|second|third|fourth)\b/)
  if (num) {
    const idx = /^\d+$/.test(num[1]) ? parseInt(num[1], 10) : ORDINALS[num[1]]
    if (matches[idx - 1]) return matches[idx - 1]
  }
  return matches.find((t) => lower.includes(t.title.toLowerCase().split(' ')[0])) ?? null
}
