import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect, useRef } from "react"
import { dropSideColumnsAtom } from "../../tab/atoms/get-side-column.ts"
import { dropSubViewsAtom } from "../../tab/atoms/list-sub-views.ts"
import { dialogViewOf, sheetViewsOf } from "../atoms/overlay-views.ts"
import { noSheetViews } from "../rules/overlay-views.ts"

// The server closes the views it stores: without this, they would show again if the session came back to the folder.
export function useCloseViewsOnMove(sessionId: string, workingFolder: string | undefined) {
  const registry = useContext(RegistryContext)
  const previous = useRef(workingFolder)
  useEffect(() => {
    const before = previous.current
    previous.current = workingFolder
    if (before === undefined || before === workingFolder) return
    registry.set(sheetViewsOf(sessionId, before), noSheetViews)
    registry.set(dialogViewOf(sessionId, before), null)
    const ofFolder = (key: string) => key === `${sessionId}\n${before}`
    registry.set(dropSubViewsAtom, ofFolder)
    registry.set(dropSideColumnsAtom, ofFolder)
  }, [registry, sessionId, workingFolder])
}
