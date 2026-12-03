import { useAtomSet } from "@effect/atom-react"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { Exit } from "effect"
import { useLayoutEffect, useState } from "react"
import type { VirtuosoHandle } from "react-virtuoso"
import { loadItemsFromAtom } from "../atoms/load-items-from.ts"

export function useJumpToMessage({
  sessionId,
  rowIds,
  list,
  following,
}: {
  sessionId: string
  rowIds: ReadonlyArray<string>
  list: React.RefObject<VirtuosoHandle | null>
  following: React.RefObject<boolean>
}) {
  const load = useAtomSet(loadItemsFromAtom, { mode: "promiseExit" })
  const [loadingId, setLoadingId] = useState<string>()
  const [failed, setFailed] = useState<UserMessageEntry>()
  const [awaited, setAwaited] = useState<string>()

  const scrollTo = (index: number) => {
    // Or the next streamed item pulls the view back to the end.
    following.current = false
    list.current?.scrollToIndex({ index, align: "start" })
  }

  const jump = async (mark: UserMessageEntry) => {
    setFailed(undefined)
    setAwaited(undefined)
    const index = rowIds.indexOf(mark.id)
    if (index !== -1) return scrollTo(index)
    setLoadingId(mark.id)
    const exit = await load({ sessionId, position: mark.position })
    setLoadingId(undefined)
    if (Exit.isFailure(exit)) setFailed(mark)
    else setAwaited(mark.id)
  }

  useLayoutEffect(() => {
    if (awaited === undefined) return
    const index = rowIds.indexOf(awaited)
    if (index === -1) return
    setAwaited(undefined)
    scrollTo(index)
  }, [rowIds, awaited])

  return {
    jump: (mark: UserMessageEntry) => void jump(mark),
    retry: () => failed && void jump(failed),
    loadingId,
    failed: failed !== undefined,
  }
}
