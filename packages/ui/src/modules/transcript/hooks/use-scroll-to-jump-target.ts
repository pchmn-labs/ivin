import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { useLayoutEffect } from "react"
import type { VirtuosoHandle } from "react-virtuoso"
import { jumpTargetOf } from "../atoms/jump-to-item.ts"
import { rowHolding, type TranscriptRow } from "../rules/turns.ts"

export function useScrollToJumpTarget({
  sessionId,
  rows,
  headerItemId,
  list,
  following,
}: {
  sessionId: string
  rows: ReadonlyArray<TranscriptRow>
  headerItemId: string | undefined
  list: React.RefObject<VirtuosoHandle | null>
  following: React.RefObject<boolean>
}) {
  const target = useAtomValue(jumpTargetOf(sessionId))
  const setTarget = useAtomSet(jumpTargetOf(sessionId))

  const targetIndex = target === null ? -1 : rowHolding(rows, target.itemId)

  useLayoutEffect(() => {
    if (target === null || list.current === null) return
    const index = rowHolding(rows, target.itemId)
    if (index === -1 && target.itemId !== headerItemId) return
    // Or the next streamed item pulls the view back to the end.
    following.current = false
    if (index === -1) list.current.scrollTo({ top: 0 })
    else list.current.scrollToIndex({ index, align: "start" })
    setTarget(null)
  }, [rows, target, headerItemId, list, following, setTarget])

  // The list opens at the target's row, since its first scroll would undo one asked in this effect.
  return targetIndex === -1 ? undefined : targetIndex
}
