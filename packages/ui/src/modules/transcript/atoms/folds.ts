import { makeKeyedValues } from "@ivin/state/keyed-values"

// What the user folded or unfolded, by turn and by step; absent keys take their default.
export const folds = makeKeyedValues<ReadonlyMap<string, boolean>>(new Map())

export const foldsOf = folds.of
