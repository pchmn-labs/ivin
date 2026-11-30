import type { CloseConfirmation } from "@ivin/plugin-api/ui"
import { Atom, type AtomRegistry } from "effect/reactivity"

export interface PendingConfirmation {
  readonly confirmation: CloseConfirmation
  readonly settle: (confirmed: boolean) => void
}

export const closeConfirmationAtom = Atom.make<PendingConfirmation | null>(null).pipe(
  Atom.keepAlive,
)

// Resolves with the user's answer; a second question while one is open refuses the first.
export const askToClose = (
  registry: AtomRegistry.AtomRegistry,
  confirmation: CloseConfirmation,
): Promise<boolean> =>
  new Promise((resolve) => {
    registry.get(closeConfirmationAtom)?.settle(false)
    registry.set(closeConfirmationAtom, {
      confirmation,
      settle: (confirmed) => {
        registry.set(closeConfirmationAtom, null)
        resolve(confirmed)
      },
    })
  })
