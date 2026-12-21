import { RegistryContext, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { Cause, Exit } from "effect"
import { AsyncResult, type Atom } from "effect/reactivity"
import { useCallback, useContext, useEffect, useState } from "react"
import { type ChangeListing, type CommittedChangeListing, type UiHost } from "@ivin/plugin-api/ui"
import { changesOf } from "../../modules/file/atoms/list-changes.ts"
import { committedBasesOf } from "../../modules/file/atoms/committed-base.ts"
import { committedChangesOf } from "../../modules/file/atoms/list-committed-changes.ts"
import { discardChangesAtom } from "../../modules/file/atoms/discard-changes.ts"
import { discardFailure } from "../../modules/file/rules/discard-failure.ts"
import { changeListingFailure } from "../../modules/file/rules/change-listing.ts"
import { runOpenView } from "../../modules/view/atoms/open-view.ts"
import { openDiffFailure } from "../../modules/tab/rules/sub-view-failure.ts"
import { useSubViewOnScreen, useWorkingFolderOf } from "./shared.ts"

const LOADING = { kind: "loading" } as const satisfies ChangeListing

const useChanges: UiHost["useChanges"] = (sessionId, kind) => {
  const workingFolder = useWorkingFolderOf(sessionId)
  const bases = useAtomValue(committedBasesOf(sessionId))
  const atom = (
    kind === "committed"
      ? committedChangesOf(sessionId, workingFolder, bases)
      : changesOf(sessionId, workingFolder)
  ) as Atom.Atom<AsyncResult.AsyncResult<CommittedChangeListing, unknown>>
  const result = useAtomValue(atom)
  const retry = useAtomRefresh(atom)
  const read = AsyncResult.isSuccess(result)
    ? result.value
    : AsyncResult.isFailure(result)
      ? changeListingFailure(Cause.squash(result.cause))
      : LOADING
  // A new base keeps the last listing on screen until its own arrives, so no view unmounts.
  const [last, setLast] = useState<{
    readonly key: string
    readonly result: typeof result
    readonly listing: CommittedChangeListing
  } | null>(null)
  const key = `${sessionId}\n${workingFolder}\n${kind}`
  if (read.kind !== "loading" && (last?.key !== key || last.result !== result)) {
    setLast({ key, result, listing: read })
  }
  const listing = read.kind === "loading" && last?.key === key ? last.listing : read
  const setBases = useAtomSet(committedBasesOf(sessionId))
  const repositories =
    kind === "committed" && listing.kind === "listed" && "repositories" in listing
      ? listing.repositories
      : undefined
  useEffect(() => {
    // A base picked before the folder listed its repositories becomes each one's own pick.
    if (repositories === undefined || bases[""] === undefined) return
    const { "": all, ...own } = bases
    setBases({ ...Object.fromEntries(repositories.map(({ name }) => [name, all])), ...own })
  }, [repositories, bases, setBases])
  return { listing, retry } as never
}

const useOpenDiff: UiHost["useOpenDiff"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    (sessionId, path, kind) =>
      runOpenView(registry, { sessionId, view: "changes/diff", params: { path, kind } }, (error) =>
        openDiffFailure(error, path),
      ),
    [registry],
  )
}

const useDiffOnScreen: UiHost["useDiffOnScreen"] = (sessionId) => {
  const selected = useSubViewOnScreen(sessionId)
  const { path, kind } = selected?.params ?? {}
  return selected?.view === "changes/diff" &&
    typeof path === "string" &&
    (kind === "working" || kind === "committed")
    ? { path, kind }
    : null
}

const useDiscardChanges: UiHost["useDiscardChanges"] = () => {
  const discard = useAtomSet(discardChangesAtom, { mode: "promiseExit" })
  return async (sessionId, paths) => {
    const exit = await discard({ sessionId, paths })
    return Exit.isFailure(exit) ? discardFailure(Cause.squash(exit.cause), paths) : undefined
  }
}

export const changesHost = {
  useChanges,
  useOpenDiff,
  useDiffOnScreen,
  useDiscardChanges,
} satisfies Partial<UiHost>
