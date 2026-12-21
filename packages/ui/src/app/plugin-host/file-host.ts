import { RegistryContext, useAtomRefresh, useAtomValue } from "@effect/atom-react"
import { Cause, Effect, Exit } from "effect"
import { AsyncResult, AtomRegistry } from "effect/reactivity"
import { useCallback, useContext, useEffect, useEffectEvent } from "react"
import type { GitStatusEntry } from "@ivin/contracts/file"
import type { UiHost } from "@ivin/plugin-api/ui"
import { openSessionsAtom } from "../../modules/session/atoms/open-sessions.ts"
import { folderKey, listFolderOf } from "../../modules/file/atoms/list-folder.ts"
import { browsableFoldersOf } from "../../modules/file/atoms/list-browsable-folders.ts"
import { gitStatusOf } from "../../modules/file/atoms/git-status.ts"
import { listFilesKey, listFilesOf } from "../../modules/file/atoms/list-files.ts"
import { listOutsideFolderOf } from "../../modules/file/atoms/list-outside-folder.ts"
import { folderChangesOf } from "../../modules/file/atoms/watch-folder.ts"
import { shownLinesOf } from "../../modules/file/atoms/shown-lines.ts"
import { useTextSearch } from "../../modules/file/hooks/use-text-search.ts"
import {
  fileListingFailure,
  folderListingFailure,
  outsideListingFailure,
  browsableFoldersFailure,
  gitStatusFailure,
} from "../../modules/file/rules/folder-listing.ts"
import { runOpenView } from "../../modules/view/atoms/open-view.ts"
import { openFileFailure } from "../../modules/tab/rules/sub-view-failure.ts"
import { folderToRevealAtom } from "../../modules/file/atoms/folder-to-reveal.ts"
import { useSubViewOnScreen, useWorkingFolderOf } from "./shared.ts"

const NO_CHANGES: ReadonlyArray<GitStatusEntry> = []

let lastShownLines = 0
const nextShownLines = () => ++lastShownLines

const useListFolder: UiHost["useListFolder"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    async (sessionId, path, folder) => {
      const atom = listFolderOf(folderKey(sessionId, path, folder))
      registry.set(atom, { sessionId, path, ...(folder !== undefined && { folder }) })
      const exit = await Effect.runPromiseExit(
        AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
      )
      return Exit.isSuccess(exit)
        ? { kind: "listed", entries: exit.value }
        : folderListingFailure(Cause.squash(exit.cause), path)
    },
    [registry],
  )
}

const useOpenFile: UiHost["useOpenFile"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    (sessionId, path, match, folder) => {
      const shownIn =
        folder ??
        registry.get(openSessionsAtom).find((session) => session.id === sessionId)?.workingFolder
      if (match !== undefined && shownIn !== undefined)
        registry.set(shownLinesOf(sessionId, shownIn, path), {
          start: match.line,
          end: match.line,
          match: { start: match.start, end: match.end },
          request: nextShownLines(),
        })
      return runOpenView(
        registry,
        {
          sessionId,
          view: "files/file",
          params: { path, ...(folder !== undefined && { folder }) },
        },
        (error) => openFileFailure(error, path),
      )
    },
    [registry],
  )
}

const useListFiles: UiHost["useListFiles"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    async (sessionId, folder) => {
      const atom = listFilesOf(listFilesKey(sessionId, folder))
      registry.set(atom, { sessionId, ...(folder !== undefined && { folder }) })
      const exit = await Effect.runPromiseExit(
        AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
      )
      return Exit.isSuccess(exit)
        ? { kind: "listed", ...exit.value }
        : fileListingFailure(Cause.squash(exit.cause))
    },
    [registry],
  )
}

const useListOutsideFolder: UiHost["useListOutsideFolder"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    async (sessionId, path) => {
      const atom = listOutsideFolderOf(folderKey(sessionId, path))
      registry.set(atom, { sessionId, path })
      const exit = await Effect.runPromiseExit(
        AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
      )
      return Exit.isSuccess(exit)
        ? { kind: "listed", ...exit.value }
        : outsideListingFailure(Cause.squash(exit.cause), path)
    },
    [registry],
  )
}

const useFolderChanges: UiHost["useFolderChanges"] = (sessionId, onChange, folder) => {
  const registry = useContext(RegistryContext)
  const workingFolder = useWorkingFolderOf(sessionId)
  const watched = folder ?? workingFolder
  const changed = useEffectEvent((paths: ReadonlyArray<string>) => onChange(paths))
  useEffect(
    () =>
      registry.subscribe(folderChangesOf(sessionId, watched), (result) => {
        if (AsyncResult.isSuccess(result)) changed(result.value.paths)
      }),
    [registry, sessionId, watched],
  )
}

const useGitStatus: UiHost["useGitStatus"] = (sessionId, folder) => {
  const workingFolder = useWorkingFolderOf(sessionId)
  const atom = gitStatusOf(sessionId, folder ?? workingFolder)
  const result = useAtomValue(atom)
  const retry = useAtomRefresh(atom)
  return {
    entries: AsyncResult.isSuccess(result) ? result.value : NO_CHANGES,
    failure: AsyncResult.isFailure(result) ? gitStatusFailure(Cause.squash(result.cause)) : null,
    retry,
  }
}

const useFileOnScreen: UiHost["useFileOnScreen"] = (sessionId, folder) => {
  const workingFolder = useWorkingFolderOf(sessionId)
  const selected = useSubViewOnScreen(sessionId)
  const path = selected?.params["path"]
  const shownFolder = selected?.params["folder"]
  const shownIn = typeof shownFolder === "string" ? shownFolder : workingFolder
  return selected?.view === "files/file" &&
    typeof path === "string" &&
    shownIn === (folder ?? workingFolder)
    ? path
    : null
}

const useBrowsableFolders: UiHost["useBrowsableFolders"] = (sessionId) => {
  const atom = browsableFoldersOf(sessionId)
  const result = useAtomValue(atom)
  const retry = useAtomRefresh(atom)
  return {
    folders: AsyncResult.isSuccess(result) ? result.value : null,
    failure: AsyncResult.isFailure(result)
      ? browsableFoldersFailure(Cause.squash(result.cause))
      : null,
    retry,
  }
}

const useFolderToReveal: UiHost["useFolderToReveal"] = (sessionId) => {
  const folder = useAtomValue(folderToRevealAtom)
  return folder?.sessionId === sessionId ? folder : null
}

export const fileHost = {
  useListFolder,
  useOpenFile,
  useListFiles,
  useListOutsideFolder,
  useTextSearch,
  useFolderChanges,
  useGitStatus,
  useFileOnScreen,
  useBrowsableFolders,
  useFolderToReveal,
} satisfies Partial<UiHost>
