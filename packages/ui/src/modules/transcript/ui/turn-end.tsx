import { useAtomValue } from "@effect/atom-react"
import { Slot } from "../../../app/slot-renderer.tsx"
import { transcriptOf } from "../atoms/get-items.ts"

export function TurnEnd({ sessionId, rowId }: { sessionId: string; rowId: string }) {
  const work = useAtomValue(transcriptOf(sessionId).work(false)(rowId))
  // A turn the user stopped or that failed shows nothing under it.
  if (work === null || work.calls === 0) return null
  if (work.outcome === "stopped" || work.outcome === "failed") return null
  const calls = work.steps.flatMap((step) => step.calls)
  return (
    <div className="iv-transcript__column">
      <div
        className="iv-transcript__item iv-transcript__turn-end"
        data-testid="transcript-turn-end"
      >
        <Slot slot="transcript.turnEnd" props={{ sessionId, calls }} />
      </div>
    </div>
  )
}
