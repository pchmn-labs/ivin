import { useAtomSet } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import { useEffect } from "react"
import { useAppCovered } from "../../../core/window/app-covered.ts"
import { useWindowFocused } from "../../../core/window/use-window-focused.ts"
import { markSeenAtom } from "../atoms/mark-seen.ts"
import { shownSessionIdAtom } from "../atoms/shown-session.ts"

export function useMarkSeen(session: Session | undefined, chatShown: boolean) {
  const covered = useAppCovered()
  const shown = useWindowFocused() && !covered && chatShown
  const markSeen = useAtomSet(markSeenAtom)
  const setShown = useAtomSet(shownSessionIdAtom)
  const unseen = session?.unseen === true
  const id = session?.id
  const statusChangedAt = session?.statusChangedAt
  useEffect(() => {
    if (!shown || id === undefined) return
    setShown(id)
    return () => setShown((current) => (current === id ? null : current))
  }, [shown, id, setShown])
  useEffect(() => {
    if (unseen && shown && id !== undefined && statusChangedAt !== undefined) {
      markSeen({ id, statusChangedAt })
    }
  }, [unseen, shown, id, statusChangedAt, markSeen])
}
