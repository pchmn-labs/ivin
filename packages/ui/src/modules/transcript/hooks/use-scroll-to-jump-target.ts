import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { useLayoutEffect, useRef } from "react"
import { jumpTargetOf } from "../atoms/jump-to-item.ts"
import { rowHolding, type TranscriptRow } from "../rules/turns.ts"
import { rowAt, scrollRowTo } from "../adapters/transcript-rows.ts"

export function useScrollToJumpTarget({
  sessionId,
  rows,
  headerItemId,
  scroller,
  following,
  pin,
}: {
  sessionId: string
  rows: ReadonlyArray<TranscriptRow>
  headerItemId: string | undefined
  scroller: React.RefObject<HTMLElement | null>
  following: React.RefObject<boolean>
  pin: (find: () => HTMLElement | null) => void
}) {
  const target = useAtomValue(jumpTargetOf(sessionId))
  const setTarget = useAtomSet(jumpTargetOf(sessionId))
  const latestRows = useRef(rows)
  latestRows.current = rows

  useLayoutEffect(() => {
    const view = scroller.current
    if (target === null || view === null) return
    const index = rowHolding(rows, target.itemId)
    if (index === -1 && target.itemId !== headerItemId) return
    // Or the next streamed item pulls the view back to the end.
    following.current = false
    const row = index === -1 ? undefined : rowAt(view, index)
    if (row) {
      scrollRowTo(view, row)
      const { itemId } = target
      pin(() => rowAt(view, rowHolding(latestRows.current, itemId)) ?? null)
    } else view.scrollTop = 0
    setTarget(null)
  }, [rows, target, headerItemId, scroller, following, pin, setTarget])
}
