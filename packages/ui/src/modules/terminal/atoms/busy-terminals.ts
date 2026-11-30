import type { AtomRegistry } from "effect/reactivity"
import { terminalsOf } from "./watch-terminals.ts"

// A feed that never answers counts as no busy terminal, so it cannot block a close.
const LOAD_TIMEOUT_MS = 1000

// The titles of the session's busy terminals, once its first list has arrived; `items` and `loaded` must be mounted.
export const busyTerminalTitles = (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
): Promise<ReadonlyArray<string>> => {
  const { items, loaded } = terminalsOf(sessionId)
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      unsubscribe()
      const titles = registry.get(loaded)
        ? registry
            .get(items)
            .filter((terminal) => terminal.busy)
            .map((terminal) => terminal.title)
        : []
      resolve(titles)
    }
    const timer = setTimeout(done, LOAD_TIMEOUT_MS)
    const unsubscribe = registry.subscribe(loaded, (isLoaded) => {
      if (isLoaded) done()
    })
    if (registry.get(loaded)) done()
  })
}
