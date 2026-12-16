import { useAtomSet } from "@effect/atom-react"
import { useEffect } from "react"
import { useWindowFocused } from "../../../core/window/use-window-focused.ts"
import { markSeenAtom } from "../atoms/mark-seen.ts"

export function useMarkSeen(sessionId: string, unseen: boolean) {
  const focused = useWindowFocused()
  const markSeen = useAtomSet(markSeenAtom)
  useEffect(() => {
    if (unseen && focused) markSeen({ sessionId })
  }, [unseen, focused, sessionId, markSeen])
}
