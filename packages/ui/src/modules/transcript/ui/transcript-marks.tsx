import { useAtomValue } from "@effect/atom-react"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { useState } from "react"
import { messageMarksOf } from "../atoms/list-user-messages.ts"
import { useJumpToItem } from "../hooks/use-jump-to-item.ts"
import { useShownRange, type ShownRangeStore } from "../hooks/use-shown-range.ts"
import { messageAtRow } from "../rules/message-marks.ts"
import { MessageMarks } from "./message-marks.tsx"

export function TranscriptMarks({
  sessionId,
  rowIds,
  range,
  firstIndex,
}: {
  sessionId: string
  rowIds: ReadonlyArray<string>
  range: ShownRangeStore
  firstIndex: number
}) {
  const marks = useAtomValue(messageMarksOf(sessionId))
  const { top, atBottom } = useShownRange(range)
  const jumpToItem = useJumpToItem()
  const [loadingId, setLoadingId] = useState<string>()
  const [failed, setFailed] = useState<UserMessageEntry>()

  const jump = async (mark: UserMessageEntry) => {
    setFailed(undefined)
    // A loaded message is scrolled to at once, so it shows no loading.
    if (!rowIds.includes(mark.id)) setLoadingId(mark.id)
    const failure = await jumpToItem(sessionId, mark.id, mark.position)
    setLoadingId(undefined)
    if (failure) setFailed(mark)
  }

  if (marks.length < 2) return null
  return (
    <MessageMarks
      messages={marks}
      litId={atBottom ? marks.at(-1)!.id : messageAtRow(marks, rowIds, top - firstIndex)}
      loadingId={loadingId}
      failed={failed !== undefined}
      onJump={(mark) => void jump(mark)}
      onRetry={() => failed && void jump(failed)}
    />
  )
}
