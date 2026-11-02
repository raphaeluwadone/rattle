import { useCallback, useEffect, useState } from 'react'
import { mergewatch } from '../data/mergewatch'
import { sortPrs, type PrItem } from '../lib/prs'
import { useLatest } from './useLatest'
import type { Undo } from './useTasks'

const POLL_MS = 30_000

/** PRs pushed by Mergewatch, re-read every 30 seconds and whenever the tab comes back into view. */
export function usePullRequests(notify: (text: string, undo?: Undo) => void) {
  const [prs, setPrs] = useState<PrItem[]>([])
  const notifyRef = useLatest(notify)

  const refresh = useCallback(() => {
    // A failed poll keeps what's on screen; the next one will catch up.
    mergewatch
      .prs()
      .then((list) => setPrs(sortPrs(list)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    refresh()
    const id = window.setInterval(refresh, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const setSnoozed = (id: string, snoozed: boolean) => setPrs((list) => list.map((p) => (p.id === id ? { ...p, snoozed } : p)))

  const snooze = useCallback(
    (pr: PrItem) => {
      setSnoozed(pr.id, true)
      const undo = () => {
        setSnoozed(pr.id, false)
        mergewatch.unsnooze(pr.id).catch(refresh)
      }
      mergewatch.snooze(pr.id).then(
        ({ markedSeen }) =>
          notifyRef.current(
            markedSeen ? `Ticked off until it changes: ${pr.title}` : `Ticked off here, but Mergewatch couldn't be reached to mark it seen.`,
            undo,
          ),
        () => {
          setSnoozed(pr.id, false)
          notifyRef.current("Couldn't tick that off. Try again.")
        },
      )
    },
    [notifyRef, refresh],
  )

  return { prs: prs.filter((p) => !p.snoozed), refresh, snooze }
}
