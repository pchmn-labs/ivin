import { Atom } from "effect/reactivity"

export type GroupPlace = "bar" | "list"

// The group whose name is being typed, and where: both the tab bar and the Sessions list draw it.
export const renamingGroupAtom = Atom.make<{
  readonly groupId: string
  readonly place: GroupPlace
} | null>(null).pipe(Atom.keepAlive)
