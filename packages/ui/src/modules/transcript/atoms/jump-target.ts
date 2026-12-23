import type { TextRange } from "@ivin/plugin-api/ui"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { Atom } from "effect/reactivity"

export interface LitRange extends TextRange {
  // Lights the offsets as they are when the text is not found there.
  readonly orOffsets?: boolean
}

export type JumpLight = "message" | LitRange

export interface JumpTarget {
  readonly itemId: string
  readonly light?: JumpLight
}

// What lights once a jump has brought it on screen; a new object for each jump.
export const lights = makeKeyedValues<JumpTarget | null>(null)

export const lightOf = lights.of

// The light, only when it is on this item, so other items do not re-render when it moves.
export const litOf = Atom.family((sessionId: string) =>
  Atom.family((itemId: string) =>
    Atom.readable((get) => {
      const light = get(lightOf(sessionId))
      return light !== null && light.itemId === itemId ? light : null
    }),
  ),
)

// Kept: a jump can be asked before the session's transcript is on screen.
export const jumpTargets = makeKeyedValues<JumpTarget | null>(null)

export const jumpTargetOf = jumpTargets.of
