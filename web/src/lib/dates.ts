const pad = (n: number) => String(n).padStart(2, '0')

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function dayOffset(key: string, now: Date): number {
  const ms = fromDateKey(key).getTime() - fromDateKey(toDateKey(now)).getTime()
  return Math.round(ms / 86_400_000)
}

export function isOverdue(due: string | null, done: boolean, now: Date): boolean {
  return !done && due !== null && dayOffset(due, now) < 0
}

export function dueLabel(due: string, done: boolean, now: Date): string {
  const offset = dayOffset(due, now)
  const date = fromDateKey(due)
  if (offset === 0) return 'Today'
  if (offset === 1) return 'Tomorrow'
  if (!done && offset < 0) {
    return 'Overdue · ' + date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}
