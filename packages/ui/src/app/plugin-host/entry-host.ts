import { RegistryContext, useAtomSet } from "@effect/atom-react"
import { useContext } from "react"
import { type ActionFailure, type UiHost } from "@ivin/plugin-api/ui"
import { openSessionOf } from "../../modules/session/atoms/open-sessions.ts"
import { copyEntryAtom } from "../../modules/file/atoms/copy-entry.ts"
import { createFileAtom } from "../../modules/file/atoms/create-file.ts"
import { createFolderAtom } from "../../modules/file/atoms/create-folder.ts"
import { moveEntryAtom } from "../../modules/file/atoms/move-entry.ts"
import { entryFailure } from "../../modules/file/rules/entry-failure.ts"
import { fileName } from "../../modules/file/rules/file-name.ts"
import {
  desktopPlatform,
  moveToTrash,
  showInFolder,
} from "../../modules/file/adapters/show-in-folder.ts"
import {
  absoluteFilePath,
  showInFolderLabel,
  trashName,
} from "../../modules/file/rules/show-in-folder.ts"
import { writeErrorAtom } from "../../modules/log/atoms/write-error.ts"
import { errorReport } from "../../modules/log/rules/error-report.ts"
import { failureOf } from "./shared.ts"

// Runs a desktop action on an entry of the session's working folder; its own message goes to the log.
const useDesktopEntry = () => {
  const registry = useContext(RegistryContext)
  const writeError = useAtomSet(writeErrorAtom)
  if (desktopPlatform() === undefined) return null
  return async (
    sessionId: string,
    path: string,
    folder: string | undefined,
    action: string,
    run: (absolutePath: string) => Promise<string | null>,
    failure: ActionFailure,
  ): Promise<ActionFailure | undefined> => {
    const root = folder ?? registry.get(openSessionOf(sessionId))?.workingFolder
    if (root === undefined) return failure
    const problem = await run(absoluteFilePath(root, path))
    if (problem === null) return undefined
    writeError(errorReport(action, new Error(problem)))
    return failure
  }
}

const useCreateEntry: UiHost["useCreateEntry"] = () => {
  const createFile = useAtomSet(createFileAtom, { mode: "promiseExit" })
  const createFolder = useAtomSet(createFolderAtom, { mode: "promiseExit" })
  return async (sessionId, path, kind, folder) =>
    failureOf(
      await (kind === "file" ? createFile : createFolder)({
        sessionId,
        path,
        ...(folder !== undefined && { folder }),
      }),
      (error) => entryFailure(error, { kind: "create", path, entry: kind }),
    )
}

const useMoveEntry: UiHost["useMoveEntry"] = () => {
  const move = useAtomSet(moveEntryAtom, { mode: "promiseExit" })
  return async (sessionId, from, to, folder) =>
    failureOf(
      await move({ sessionId, from, to, ...(folder !== undefined && { folder }) }),
      (error) => entryFailure(error, { kind: "move", from, to }),
    )
}

const useCopyEntry: UiHost["useCopyEntry"] = () => {
  const copy = useAtomSet(copyEntryAtom, { mode: "promiseExit" })
  return async (sessionId, from, to, folder) =>
    failureOf(
      await copy({ sessionId, from, to, ...(folder !== undefined && { folder }) }),
      (error) => entryFailure(error, { kind: "copy", from, to }),
    )
}

const useTrashEntry: UiHost["useTrashEntry"] = () => {
  const onDesktop = useDesktopEntry()
  const platform = desktopPlatform()
  if (onDesktop === null || platform === undefined) return null
  return (sessionId, path, folder) =>
    onDesktop(sessionId, path, folder, "Move to trash", moveToTrash, {
      text: `Couldn't move “${fileName(path)}” to ${trashName(platform)}. Check that it still exists and that you may delete it, then retry.`,
      retryable: true,
    })
}

const useRevealEntry: UiHost["useRevealEntry"] = () => {
  const onDesktop = useDesktopEntry()
  const platform = desktopPlatform()
  if (onDesktop === null || platform === undefined) return null
  const label = showInFolderLabel(platform)
  return {
    label,
    reveal: (sessionId, path, folder) =>
      onDesktop(sessionId, path, folder, label, showInFolder, {
        text: `“${fileName(path)}” could not be shown: it no longer exists.`,
        retryable: false,
      }),
  }
}

export const entryHost = {
  useCreateEntry,
  useMoveEntry,
  useCopyEntry,
  useTrashEntry,
  useRevealEntry,
} satisfies Partial<UiHost>
