import { useAtomValue } from "@effect/atom-react"
import { Slot } from "../../../app/slot-renderer.tsx"
import { transcriptOf } from "../atoms/get-items.ts"

export function TurnEnd({
  sessionId,
  rowId,
  turnId,
}: {
  sessionId: string
  rowId: string
  turnId: string
}) {
  const work = useAtomValue(transcriptOf(sessionId).work(false)(rowId))
  const isLast = useAtomValue(transcriptOf(sessionId).lastTurnRow) === rowId
  if (work === null || work.calls === 0) return null
  // The turn ended on the user's stop or on a failure, not on an answer.
  if (work.outcome === "stopped" || work.outcome === "failed") return null
  return (
    <div className="iv-transcript__column">
      <div
        className="iv-transcript__item iv-transcript__turn-end"
        data-testid="transcript-turn-end"
      >
        <Slot
          slot="transcript.turnEnd"
          props={{ sessionId, turnId, isLast, calls: work.toolCalls }}
        />
      </div>
    </div>
  )
}
