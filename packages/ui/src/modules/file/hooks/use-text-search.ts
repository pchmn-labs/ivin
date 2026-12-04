import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { TextSearchFound, TextSearchQuery, TextSearchResult } from "@ivin/plugin-api/ui"
import { Cause } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { useContext, useEffect, useRef, useState } from "react"
import { openSessionsAtom } from "../../session/atoms/open-sessions.ts"
import { searchTextOf, type TextSearchState } from "../atoms/search-text.ts"
import { folderChangesOf } from "../atoms/watch-folder.ts"
import { textSearchFailure } from "../rules/text-search-failure.ts"

const NO_SEARCH: Atom.Atom<AsyncResult.AsyncResult<TextSearchState, unknown>> = Atom.make(
  AsyncResult.initial<TextSearchState, unknown>(),
)

const resultOf = (
  result: AsyncResult.AsyncResult<TextSearchState, unknown>,
  previous: TextSearchFound | null,
): TextSearchResult => {
  if (AsyncResult.isFailure(result)) return textSearchFailure(Cause.squash(result.cause))
  if (!AsyncResult.isSuccess(result)) return { kind: "searching", previous }
  const { files, count, limited, done } = result.value
  if (done) return { kind: "found", found: { files, count, limited } }
  // The last results stay until the new search ends, so a rerun after a change does not flicker.
  return { kind: "searching", previous: previous ?? (count > 0 ? { files, count, limited } : null) }
}

export function useTextSearch(sessionId: string, query: TextSearchQuery | null, folder?: string) {
  const registry = useContext(RegistryContext)
  const workingFolder =
    useAtomValue(openSessionsAtom).find((session) => session.id === sessionId)?.workingFolder ?? ""
  const searched = folder ?? workingFolder
  const [run, setRun] = useState(0)
  const searching = query !== null && query.text !== ""
  const atom: Atom.Atom<AsyncResult.AsyncResult<TextSearchState, unknown>> = searching
    ? searchTextOf(sessionId, searched, run, query)
    : NO_SEARCH
  const found = useRef<TextSearchFound | null>(null)
  const value = useAtomValue(atom)
  const result: TextSearchResult = searching ? resultOf(value, found.current) : { kind: "idle" }
  useEffect(() => {
    found.current =
      result.kind === "found" ? result.found : result.kind === "searching" ? found.current : null
  })
  useEffect(() => {
    if (!searching) return
    return registry.subscribe(folderChangesOf(sessionId, searched), (change) => {
      if (AsyncResult.isSuccess(change)) setRun((current) => current + 1)
    })
  }, [registry, sessionId, searched, searching])
  return { result, retry: () => setRun((current) => current + 1) }
}
