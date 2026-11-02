import { useCallback, useRef, useState } from 'react'
import { respond, type Change, type Context, type Pending } from '../lib/assistant'
import type { Message, Task } from '../lib/types'
import { useLatest } from './useLatest'
import type { Undo } from './useTasks'

interface Options {
  tasks: Task[]
  /** PRs and calendar the assistant can answer questions about. */
  context: Context
  apply: (change: Change) => Undo
  speak: (text: string) => void
  notify: (text: string, undo: Undo) => void
}

/** Chat transcript plus the utterance pipeline: parse, apply the change, reply, offer undo. */
export function useAssistant(options: Options) {
  const [messages, setMessages] = useState<Message[]>([])
  const pending = useRef<Pending | null>(null)
  const latest = useLatest(options)

  const push = useCallback((role: Message['role'], text: string) => {
    setMessages((ms) => [...ms, { id: crypto.randomUUID(), role, text }])
  }, [])

  const say = useCallback(
    (text: string, spoken = text) => {
      push('assistant', text)
      latest.current.speak(spoken)
    },
    [push, latest],
  )

  const handle = useCallback(
    (text: string) => {
      if (!text.trim()) return
      push('user', text)
      const { tasks, context, apply, notify } = latest.current
      const reply = respond(text, tasks, pending.current, new Date(), context)
      pending.current = reply.pending ?? null
      if (reply.change) notify(reply.change.toast, apply(reply.change))
      say(reply.text, reply.spoken)
    },
    [push, say, latest],
  )

  return { messages, say, handle }
}
