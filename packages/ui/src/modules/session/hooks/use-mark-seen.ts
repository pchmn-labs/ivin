import { useAtomSet } from "@effect/atom-react"
import { useEffect } from "react"
import { useAppCovered } from "../../../core/window/app-covered.ts"
import { useWindowFocused } from "../../../core/window/use-window-focused.ts"
import { markSeenAtom } from "../atoms/mark-seen.ts"

export function useMarkSeen(sessionId: string, unseen: boolean) {
  const covered = useAppCovered()
  const shown = useWindowFocused() && !covered
  const markSeen = useAtomSet(markSeenAtom)
  useEffect(() => {
    if (unseen && shown) markSeen({ sessionId })
  }, [unseen, shown, sessionId, markSeen])
}
