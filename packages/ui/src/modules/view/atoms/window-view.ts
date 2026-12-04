import type { SubView } from "@ivin/contracts/tab"
import { Atom, type AtomRegistry } from "effect/reactivity"
import { closeAfterConfirming } from "./confirm-closing.ts"
import { WINDOW_OWNER } from "./view-lives.ts"

// The one view over the whole window, for every project; never stored.
export const windowViewAtom = Atom.make<SubView | null>(null).pipe(Atom.keepAlive)

// True when no window view is left on screen.
export const closeWindowView = async (registry: AtomRegistry.AtomRegistry): Promise<boolean> => {
  const shown = registry.get(windowViewAtom)
  return (
    shown === null ||
    closeAfterConfirming(registry, WINDOW_OWNER, shown, () => registry.set(windowViewAtom, null))
  )
}
