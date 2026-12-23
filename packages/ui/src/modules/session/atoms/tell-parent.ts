import { makeKeyedValues } from "@ivin/state/keyed-values"

// Whether a child session tells its parent when it is done; read by its first message.
export const tellParents = makeKeyedValues<boolean>(true)

export const tellParentOf = tellParents.of
