import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useRef, type RefObject } from "react"
import { shownTranscriptActionsAtom } from "../../plugin/atoms/contributions.ts"
import { runTranscriptAction } from "../../plugin/atoms/run-transcript-action.ts"
import { useTranscriptSelection } from "../hooks/use-transcript-selection.ts"
import { SelectionMenu } from "./selection-menu.tsx"

export function SelectionActions({
  sessionId,
  container,
}: {
  sessionId: string
  container: RefObject<HTMLElement | null>
}) {
  const registry = useContext(RegistryContext)
  const actions = useAtomValue(shownTranscriptActionsAtom).filter(
    (contribution) => contribution.action.on === "selection",
  )
  const menu = useRef<HTMLDivElement>(null)
  const { shown, close } = useTranscriptSelection({
    sessionId,
    container,
    menu,
    off: actions.length === 0,
  })
  if (shown === null || actions.length === 0) return null
  return (
    <SelectionMenu
      // A new selection draws a new menu, with the focus back on its first action.
      key={shown.selection.itemIds.join() + shown.selection.text}
      range={shown.range}
      text={shown.selection.text}
      actions={actions}
      container={container}
      menu={menu}
      onRun={(contribution) => {
        close()
        runTranscriptAction(registry, contribution, {
          on: "selection",
          selection: shown.selection,
        })
      }}
      onClose={close}
    />
  )
}
