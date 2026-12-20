import { useAtomValue } from "@effect/atom-react"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { useContext, useMemo, useState } from "react"
import type { MarkedItem } from "@ivin/plugin-api/ui"
import { shownTranscriptMarksAtom } from "../../plugin/atoms/contributions.ts"
import { messageMarksOf } from "../atoms/list-user-messages.ts"
import { useJumpToItem } from "../hooks/use-jump-to-item.ts"
import { useShownRange, type ShownRangeStore } from "../hooks/use-shown-range.ts"
import { messageAtRow, turnsHolding } from "../rules/message-marks.ts"
import { MessageMarks } from "./message-marks.tsx"
import { TranscriptLaneContext } from "./transcript-lane-context.ts"

type Props = {
  sessionId: string
  rowIds: ReadonlyArray<string>
  range: ShownRangeStore
  firstIndex: number
}

// Host component for `transcript.right`: reads the transcript view's live list measurements from context.
export function HostTranscriptMarks({ sessionId }: { sessionId: string }) {
  const { marks } = useContext(TranscriptLaneContext)
  if (marks === undefined) return null
  return <TranscriptMarks sessionId={sessionId} {...marks} />
}

// Each contribution is a hook: a new key when plugins come or go keeps the hook order fixed per mount.
export function TranscriptMarks(props: Props) {
  const contributions = useAtomValue(shownTranscriptMarksAtom)
  return (
    <MarksOf
      key={contributions.map((contribution) => contribution.pluginId).join(" ")}
      {...props}
      useMarked={contributions.map((contribution) => contribution.marks.useMarked)}
    />
  )
}

function MarksOf({
  sessionId,
  rowIds,
  range,
  firstIndex,
  useMarked,
}: Props & {
  useMarked: ReadonlyArray<(sessionId: string) => ReadonlyArray<MarkedItem>>
}) {
  const marks = useAtomValue(messageMarksOf(sessionId))
  const markedItems = useMarked.flatMap((use) => use(sessionId))
  const positions = markedItems.map((item) => item.position).join()
  const marked = useMemo(
    () =>
      turnsHolding(
        marks,
        markedItems.map((item) => item.position),
      ),
    // `positions` stands for the items, which a plugin may give anew on each render.
    [marks, positions],
  )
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
      sessionId={sessionId}
      messages={marks}
      marked={marked}
      litId={atBottom ? marks.at(-1)!.id : messageAtRow(marks, rowIds, top - firstIndex)}
      loadingId={loadingId}
      failed={failed !== undefined}
      onJump={(mark) => void jump(mark)}
      onRetry={() => failed && void jump(failed)}
    />
  )
}
