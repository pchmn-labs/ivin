import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useRef, type RefObject } from "react"
import { transcriptActionsAtom } from "../../plugin/atoms/contributions.ts"
import { runTranscriptAction } from "../../plugin/atoms/run-transcript-action.ts"
import { useTranscriptSelection } from "../hooks/use-transcript-selection.ts"
import { SelectionBar } from "./selection-bar.tsx"

export function SelectionActions({
  sessionId,
  container,
}: {
  sessionId: string
  container: RefObject<HTMLElement | null>
}) {
  const registry = useContext(RegistryContext)
  const actions = useAtomValue(transcriptActionsAtom).filter(
    (contribution) => contribution.action.on === "selection",
  )
  const bar = useRef<HTMLDivElement>(null)
  const { shown, close } = useTranscriptSelection({
    sessionId,
    container,
    bar,
    off: actions.length === 0,
  })
  if (shown === null || actions.length === 0) return null
  return (
    <SelectionBar
      // A new selection draws a new bar, with the focus back on its first action.
      key={shown.selection.itemIds.join() + shown.selection.text}
      range={shown.range}
      text={shown.selection.text}
      actions={actions}
      container={container}
      bar={bar}
      onRun={(contribution) => {
        close()
        runTranscriptAction(registry, contribution, shown.selection)
      }}
      onClose={close}
    />
  )
}
