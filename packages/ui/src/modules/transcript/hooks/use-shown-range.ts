import { useCallback, useRef, useState, useSyncExternalStore } from "react"
import { firstRowInView } from "../adapters/transcript-rows.ts"

const AT_BOTTOM_SLACK = 4
const READING_LINE = 1 / 3

// A row only its end shows of, above the reading line, is one the reader has left.
const rowRead = (view: HTMLElement) => {
  const line = view.scrollTop + view.clientHeight * READING_LINE
  let row: Element | null | undefined = firstRowInView(view)
  for (; row instanceof HTMLElement; row = row.nextElementSibling) {
    if (row.offsetTop >= view.scrollTop - 1 || row.offsetTop + row.offsetHeight > line) return row
  }
  return firstRowInView(view)
}

interface ShownRange {
  // The row's data-index, which stays the row's when rows are prepended.
  readonly top: number
  readonly atBottom: boolean
}

// Lets the list report what it shows without re-rendering itself on each scroll.
export function useShownRangeStore() {
  const [store] = useState(() => {
    let range: ShownRange = { top: 0, atBottom: true }
    const listeners = new Set<() => void>()
    const set = (next: Partial<ShownRange>) => {
      if (Object.entries(next).every(([key, value]) => range[key as keyof ShownRange] === value))
        return
      range = { ...range, ...next }
      for (const listener of listeners) listener()
    }
    return {
      setTop: (top: number) => set({ top }),
      setAtBottom: (atBottom: boolean) => set({ atBottom }),
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      },
      read: () => range,
    }
  })
  return store
}

export type ShownRangeStore = ReturnType<typeof useShownRangeStore>

export const useShownRange = (store: ShownRangeStore) =>
  useSyncExternalStore(store.subscribe, store.read)

// Reports what the list shows on each scroll, and when its content changes size without a scroll.
export function useWatchShownRange(store: ShownRangeStore) {
  const cleanup = useRef<() => void>(undefined)
  return useCallback(
    (view: HTMLElement | null) => {
      cleanup.current?.()
      cleanup.current = undefined
      if (!view) return
      const report = () => {
        const row = rowRead(view)
        if (row) store.setTop(Number(row.dataset.index))
        store.setAtBottom(view.scrollHeight - view.clientHeight - view.scrollTop <= AT_BOTTOM_SLACK)
      }
      const resizes = new ResizeObserver(report)
      const content = view.querySelector(".iv-transcript__content")
      if (content) resizes.observe(content)
      view.addEventListener("scroll", report, { passive: true })
      report()
      cleanup.current = () => {
        resizes.disconnect()
        view.removeEventListener("scroll", report)
      }
    },
    [store],
  )
}
