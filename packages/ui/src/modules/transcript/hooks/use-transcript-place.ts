import { RegistryContext } from "@effect/atom-react"
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react"
import { transcriptOf } from "../atoms/get-items.ts"
import { trimTranscriptAtom } from "../atoms/trim-transcript.ts"
import { placeToRestore, type TranscriptPlace } from "../rules/transcript-place.ts"
import { firstRowInView, offsetInView, rowWithId, scrollRowTo } from "../ui/transcript-rows.ts"

const ANCHORS = 5

export function useRestoredPlace({
  sessionId,
  loaded,
  firstIndex,
}: {
  sessionId: string
  loaded: boolean
  firstIndex: number
}) {
  const registry = useContext(RegistryContext)
  // Read once: the place applies to the rows the view opens with.
  const [restored] = useState(() =>
    loaded ? placeToRestore(registry.get(transcriptOf(sessionId).place), firstIndex) : undefined,
  )
  return restored
}

// Keeps the first row in view where it is: across a restore, rows loaded above it, and unmounting.
export function useReadingPlace({
  sessionId,
  firstIndex,
  rows,
  following,
  restored,
}: {
  sessionId: string
  firstIndex: number
  rows: unknown
  following: React.RefObject<boolean>
  restored: TranscriptPlace | undefined
}) {
  const registry = useContext(RegistryContext)
  const view = useRef<HTMLElement | null>(null)
  // Several rows, since the oldest turn's row takes a new id once its first items load.
  const readAt = useRef<number | null>(null)
  const reading = useRef<ReadonlyArray<{ rowId: string; offset: number }>>(
    restored?.rowId === undefined ? [] : [{ rowId: restored.rowId, offset: restored.offset }],
  )
  const latestFirstIndex = useRef(firstIndex)
  latestFirstIndex.current = firstIndex

  const read = useCallback(() => {
    const element = view.current
    if (!element) return
    const read: Array<{ rowId: string; offset: number }> = []
    let row: Element | null | undefined = firstRowInView(element)
    for (; row instanceof HTMLElement && read.length < ANCHORS; row = row.nextElementSibling) {
      const rowId = row.dataset.listRow
      if (rowId !== undefined) read.push({ rowId, offset: offsetInView(element, row) })
    }
    reading.current = read
    readAt.current = element.scrollTop
  }, [])

  const goBack = () => {
    const element = view.current
    // A view moved since it was read is being scrolled, which this must not fight.
    if (!element || (readAt.current !== null && element.scrollTop !== readAt.current)) return
    for (const { rowId, offset } of reading.current) {
      const row = rowWithId(element, rowId)
      if (!row) continue
      if (Math.abs(offsetInView(element, row) - offset) < 1) return
      scrollRowTo(element, row, offset)
      read()
      return
    }
  }

  // Scroll anchoring leaves a view at its very top behind the items loaded above it.
  useLayoutEffect(() => {
    if (!following.current) goBack()
  }, [firstIndex, rows])

  useEffect(
    () => () => {
      const place = {
        firstIndex: latestFirstIndex.current,
        atEnd: following.current,
        rowId: reading.current[0]?.rowId,
        offset: reading.current[0]?.offset ?? 0,
      }
      registry.set(transcriptOf(sessionId).place, place)
      // Reopening at the end needs only the last page; a place scrolled back keeps what it has.
      if (place.atEnd) registry.set(trimTranscriptAtom, sessionId)
    },
    [registry, sessionId, following],
  )

  const listRef = useCallback(
    (element: HTMLElement | null) => {
      view.current?.removeEventListener("scroll", read)
      // React detaches the ref before the unmount's cleanup runs, which saves what was read last.
      if (!element) return
      view.current = element
      element.addEventListener("scroll", read, { passive: true })
      if (restored) goBack()
    },
    [read],
  )
  return listRef
}
