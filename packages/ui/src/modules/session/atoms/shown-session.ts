import { Atom } from "effect/reactivity"

// The session whose chat this window shows while it has the focus and nothing covers it.
export const shownSessionIdAtom = Atom.make<string | null>(null).pipe(Atom.keepAlive)
