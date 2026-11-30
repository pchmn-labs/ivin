import { useEffect, useState } from "react"

// --iv-duration-base, the duration of iv-turn-leave in turn-work.css.
export const LEAVE_MS = 180

const sameIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((id, index) => id === b[index])

// The ids that were shown last render and are not now, for as long as their exit plays.
export function useLeavingIds(ids: ReadonlyArray<string>, scope: boolean): ReadonlySet<string> {
  const [seen, setSeen] = useState({ ids, scope })
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())
  // A change of scope is the user's doing, not the turn's: nothing leaves then.
  if (seen.scope !== scope) {
    setSeen({ ids, scope })
    setLeaving(new Set())
  } else if (!sameIds(ids, seen.ids)) {
    const next = new Set(leaving)
    for (const id of seen.ids) if (!ids.includes(id)) next.add(id)
    for (const id of ids) next.delete(id)
    setSeen({ ids, scope })
    setLeaving(next)
  }
  useEffect(() => {
    if (leaving.size === 0) return
    const timer = setTimeout(() => setLeaving(new Set()), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving])
  return leaving
}
