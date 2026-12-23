import { Atom } from "effect/reactivity"
import type { TabSelection } from "../rules/tab-selection.ts"

// The tabs selected together, in the tab bar and the Sessions list alike.
export const tabSelectionAtom = Atom.make<TabSelection | null>(null).pipe(Atom.keepAlive)
