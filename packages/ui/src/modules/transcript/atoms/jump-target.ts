import type { TextRange } from "@ivin/plugin-api/ui"
import { makeKeyedValues } from "@ivin/state/keyed-values"

export type JumpLight = "message" | TextRange

export interface JumpTarget {
  readonly itemId: string
  readonly light?: JumpLight
}

// What lights once a jump has brought it on screen; a new object for each jump.
export const lights = makeKeyedValues<JumpTarget | null>(null)

export const lightOf = lights.of

// Kept: a jump can be asked before the session's transcript is on screen.
export const jumpTargets = makeKeyedValues<JumpTarget | null>(null)

export const jumpTargetOf = jumpTargets.of
