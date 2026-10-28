import type { Task } from './types'

export interface Category {
  emoji: string
  color: string
}

export const CATEGORY_MAP: Record<string, Category> = {
  Work: { emoji: '💼', color: 'oklch(62% 0.1 250)' },
  Home: { emoji: '🏠', color: 'oklch(62% 0.1 150)' },
  Personal: { emoji: '🌿', color: 'oklch(68% 0.11 85)' },
}

const JIRA: Category = { emoji: '🎫', color: 'oklch(70% 0.03 250)' }
const URGENT: Category = { emoji: '🔥', color: 'oklch(58% 0.17 18)' }
const DEFAULT: Category = { emoji: '📝', color: 'oklch(55% 0.02 30)' }
const FALLBACK_PALETTE: Category[] = [
  { emoji: '🎯', color: 'oklch(64% 0.1 320)' },
  { emoji: '📎', color: 'oklch(60% 0.1 200)' },
  { emoji: '🗂️', color: 'oklch(58% 0.1 30)' },
]

function hashFallback(str: string): Category {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 997
  return FALLBACK_PALETTE[h % FALLBACK_PALETTE.length]
}

export function categoryFor(t: Pick<Task, 'jiraKey' | 'project' | 'priority'>): Category {
  if (t.jiraKey) return JIRA
  if (t.project) return CATEGORY_MAP[t.project] ?? hashFallback(t.project)
  if (t.priority === 'high') return URGENT
  return DEFAULT
}
