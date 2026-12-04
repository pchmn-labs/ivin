import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { Exit } from "effect"
import { useContext, useState, type RefObject } from "react"
import { fileEditOf, unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { isUnsaved as isUnsavedEdit } from "../../file/rules/file-edit.ts"
import { writeFileAtom } from "../../file/atoms/write-file.ts"
import { noEdit } from "../../file/rules/file-edit.ts"
import { closingOf, confirmViewClosing } from "../../view/atoms/confirm-closing.ts"
import { editedFileOf, folderOf } from "../rules/sub-views.ts"
import { closeSubViewAtom } from "../atoms/close-sub-view.ts"
import { openSubViewAtom } from "../atoms/open-sub-view.ts"
import { selectSessionTabAtom } from "../atoms/select-session-tab.ts"
import { setFullWidthAtom } from "../atoms/set-full-width.ts"
import {
  closeFileFailure,
  selectSessionTabFailure,
  switchModeFailure,
} from "../rules/sub-view-failure.ts"

interface Failure {
  readonly message: string
  readonly retry: () => void
}

export function useSubViewActions(
  sessionId: string,
  workingFolder: string,
  card: RefObject<HTMLElement | null>,
) {
  const open = useAtomSet(openSubViewAtom)
  const close = useAtomSet(closeSubViewAtom, { mode: "promiseExit" })
  const setFullWidth = useAtomSet(setFullWidthAtom, { mode: "promiseExit" })
  const selectSessionTab = useAtomSet(selectSessionTabAtom, { mode: "promiseExit" })
  const [failure, setFailure] = useState<Failure | null>(null)
  const unsaved = useAtomValue(unsavedPathsOf(sessionId))
  // Kept once the prompt closes, so its text stays while it fades out.
  const [closing, setClosing] = useState<SubView | null>(null)
  const [confirming, setConfirming] = useState(false)
  const write = useAtomSet(writeFileAtom, { mode: "promise" })
  const registry = useContext(RegistryContext)

  const closeNow = async (subView: SubView) => {
    const hadFocus = card.current?.contains(document.activeElement) ?? false
    setFailure(null)
    const viewClosing = closingOf(registry, sessionId, subView)
    const exit = await close({ sessionId, workingFolder, subView })
    if (Exit.isFailure(exit))
      return setFailure({
        message: closeFileFailure(subView),
        retry: () => void closeNow(subView),
      })
    const edited = editedFileOf(subView)
    if (edited !== null)
      registry.set(fileEditOf(sessionId, folderOf(subView) ?? workingFolder, edited), noEdit)
    viewClosing?.onClose?.()
    // The focused close button is gone with its tab.
    if (hadFocus)
      card.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
  }

  const isUnsaved = (subView: SubView) => {
    const edited = editedFileOf(subView)
    // The same path may be unsaved in another folder the session browses.
    return (
      edited !== null &&
      unsaved.includes(edited) &&
      isUnsavedEdit(registry.get(fileEditOf(sessionId, folderOf(subView) ?? workingFolder, edited)))
    )
  }

  const closeFile = async (subView: SubView) => {
    if (!isUnsaved(subView)) {
      if (!(await confirmViewClosing(registry, sessionId, subView))) return
      return closeNow(subView)
    }
    setClosing(subView)
    setConfirming(true)
  }

  const closeMany = async (subViews: ReadonlyArray<SubView>) => {
    // A file with unsaved edits stays: its prompt handles one file at a time.
    for (const subView of subViews) {
      if (isUnsaved(subView)) continue
      if (await confirmViewClosing(registry, sessionId, subView)) await closeNow(subView)
    }
  }

  const saveAndClose = async (subView: SubView) => {
    setConfirming(false)
    const path = editedFileOf(subView)
    if (
      path !== null &&
      (await write({ sessionId, workingFolder: folderOf(subView) ?? workingFolder, path }))
    )
      await closeNow(subView)
    // Its failure shows in its own view.
    else open({ sessionId, workingFolder, subView })
  }

  const switchMode = async (to: boolean) => {
    setFailure(null)
    const exit = await setFullWidth({ sessionId, workingFolder, fullWidth: to })
    if (Exit.isFailure(exit))
      setFailure({ message: switchModeFailure(to), retry: () => void switchMode(to) })
  }

  const showSession = async () => {
    setFailure(null)
    const exit = await selectSessionTab({ sessionId, workingFolder })
    if (Exit.isFailure(exit))
      setFailure({ message: selectSessionTabFailure, retry: () => void showSession() })
  }

  return {
    failure,
    closing,
    confirming,
    setConfirming,
    isUnsaved,
    closeFile,
    closeMany,
    closeNow,
    saveAndClose,
    switchMode,
    showSession,
  }
}
