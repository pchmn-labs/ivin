import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ActionFailure } from "@ivin/plugin-api/ui"
import { Cause, Exit } from "effect"
import { useCallback, useLayoutEffect } from "react"
import type { VirtuosoHandle } from "react-virtuoso"
import { jumpTargetOf, jumpToItemAtom } from "../atoms/jump-to-item.ts"
import { jumpFailure } from "../rules/jump-failure.ts"
import { rowHolding, type TranscriptRow } from "../rules/turns.ts"

export function useJumpToItem() {
  const jump = useAtomSet(jumpToItemAtom, { mode: "promiseExit" })
  return useCallback(
    async (
      sessionId: string,
      itemId: string,
      position?: number,
    ): Promise<ActionFailure | undefined> => {
      const exit = await jump(
        position === undefined ? { sessionId, itemId } : { sessionId, itemId, position },
      )
      // A jump that a later one replaced did not fail.
      if (Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return undefined
      return jumpFailure(Cause.squash(exit.cause))
    },
    [jump],
  )
}

// `headerId`: the item drawn in the list's header rather than in a row.
export function useScrollToJumpTarget({
  sessionId,
  rows,
  headerId,
  list,
  following,
}: {
  sessionId: string
  rows: ReadonlyArray<TranscriptRow>
  headerId: string | undefined
  list: React.RefObject<VirtuosoHandle | null>
  following: React.RefObject<boolean>
}) {
  const target = useAtomValue(jumpTargetOf(sessionId))
  const setTarget = useAtomSet(jumpTargetOf(sessionId))

  useLayoutEffect(() => {
    if (target === null || list.current === null) return
    const index = rowHolding(rows, target.itemId)
    if (index === -1 && target.itemId !== headerId) return
    // Or the next streamed item pulls the view back to the end.
    following.current = false
    if (index === -1) list.current.scrollTo({ top: 0 })
    else list.current.scrollToIndex({ index, align: "start" })
    setTarget(null)
  }, [rows, target, headerId, list, following, setTarget])
}
