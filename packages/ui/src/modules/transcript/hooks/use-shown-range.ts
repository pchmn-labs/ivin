import { useState, useSyncExternalStore } from "react"

interface ShownRange {
  // Virtuoso's index, which stays the row's when rows are prepended.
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
