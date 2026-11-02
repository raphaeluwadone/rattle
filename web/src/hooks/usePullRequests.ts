import { useCallback, useEffect, useState } from 'react'
import { mergewatch } from '../data/mergewatch'
import { sortPrs, type PrItem } from '../lib/prs'

const POLL_MS = 30_000

/** PRs pushed by Mergewatch, re-read every 30 seconds and whenever the tab comes back into view. */
export function usePullRequests() {
  const [prs, setPrs] = useState<PrItem[]>([])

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

  return { prs, refresh }
}
