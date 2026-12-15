import { useAtomValue } from "@effect/atom-react"
import { Slot } from "../../../app/slot-renderer.tsx"
import { transcriptOf } from "../atoms/get-items.ts"

export function TurnEnd({ sessionId, rowId }: { sessionId: string; rowId: string }) {
  const work = useAtomValue(transcriptOf(sessionId).work(false)(rowId))
  if (work === null || work.calls === 0) return null
  // The turn ended on the user's stop or on a failure, not on an answer.
  if (work.outcome === "stopped" || work.outcome === "failed") return null
  return (
    <div className="iv-transcript__column">
      <div
        className="iv-transcript__item iv-transcript__turn-end"
        data-testid="transcript-turn-end"
      >
        <Slot slot="transcript.turnEnd" props={{ sessionId, calls: work.toolCalls }} />
      </div>
    </div>
  )
}
