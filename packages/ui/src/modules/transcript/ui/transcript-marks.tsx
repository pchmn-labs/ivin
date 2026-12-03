import { useAtomValue } from "@effect/atom-react"
import type { VirtuosoHandle } from "react-virtuoso"
import { messageMarksOf } from "../atoms/list-user-messages.ts"
import { useJumpToMessage } from "../hooks/use-jump-to-message.ts"
import { useShownRange, type ShownRangeStore } from "../hooks/use-shown-range.ts"
import { messageAtRow } from "../rules/message-marks.ts"
import { MessageMarks } from "./message-marks.tsx"

export function TranscriptMarks({
  sessionId,
  rowIds,
  range,
  list,
  following,
  firstIndex,
}: {
  sessionId: string
  rowIds: ReadonlyArray<string>
  range: ShownRangeStore
  list: React.RefObject<VirtuosoHandle | null>
  following: React.RefObject<boolean>
  firstIndex: number
}) {
  const marks = useAtomValue(messageMarksOf(sessionId))
  const { top, atBottom } = useShownRange(range)
  const { jump, retry, loadingId, failed } = useJumpToMessage({
    sessionId,
    rowIds,
    list,
    following,
  })
  if (marks.length < 2) return null
  return (
    <MessageMarks
      messages={marks}
      litId={atBottom ? marks.at(-1)!.id : messageAtRow(marks, rowIds, top - firstIndex)}
      loadingId={loadingId}
      failed={failed}
      onJump={jump}
      onRetry={retry}
    />
  )
}
