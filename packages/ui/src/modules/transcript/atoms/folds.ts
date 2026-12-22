import { makeKeyedValues } from "@ivin/state/keyed-values"
import { Atom } from "effect/reactivity"

// What the user folded or unfolded, by turn and by step; absent keys take their default.
export const folds = makeKeyedValues<ReadonlyMap<string, boolean>>(new Map())

export const foldsOf = folds.of

// One fold's state, so a row re-renders only when its own key changes.
export const foldOf = Atom.family((sessionId: string) =>
  Atom.family((key: string) => Atom.readable((get) => get(foldsOf(sessionId)).get(key))),
)

export const setFoldAtom = Atom.writable(
  () => undefined,
  (ctx, fold: { sessionId: string; key: string; open: boolean }) => {
    const all = foldsOf(fold.sessionId)
    ctx.set(all, new Map(ctx.get(all)).set(fold.key, fold.open))
  },
)
