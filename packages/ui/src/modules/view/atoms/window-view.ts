import type { SubView } from "@ivin/contracts/tab"
import { Atom } from "effect/reactivity"

// The one view over the whole window, for every project; never stored.
export const windowViewAtom = Atom.make<SubView | null>(null).pipe(Atom.keepAlive)
