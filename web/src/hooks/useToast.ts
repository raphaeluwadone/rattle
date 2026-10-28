import { useCallback, useEffect, useRef, useState } from 'react'
import type { Undo } from './useTasks'

export interface ToastState {
  id: number
  text: string
  undo?: Undo
}

const DURATION_MS = 4500

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setToast(null)
  }, [])

  const show = useCallback((text: string, undo?: Undo) => {
    window.clearTimeout(timer.current)
    setToast({ id: Date.now(), text, undo })
    timer.current = window.setTimeout(() => setToast(null), DURATION_MS)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { toast, show, dismiss }
}
