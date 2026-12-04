import { RegistryContext } from "@effect/atom-react"
import type { ActionFailure } from "@ivin/plugin-api/ui"
import { Cause, Effect, Exit } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { useCallback, useContext } from "react"
import { jumpToItemOf } from "../atoms/jump-to-item.ts"
import { jumpFailure } from "../rules/jump-failure.ts"

export function useJumpToItem() {
  const registry = useContext(RegistryContext)
  return useCallback(
    async (
      sessionId: string,
      itemId: string,
      knownPosition?: number,
    ): Promise<ActionFailure | undefined> => {
      const jump = jumpToItemOf(sessionId)
      registry.set(
        jump,
        knownPosition === undefined ? { itemId } : { itemId, position: knownPosition },
      )
      const exit = await Effect.runPromiseExit(
        AtomRegistry.getResult(registry, jump, { suspendOnWaiting: true }),
      )
      // A jump that a later one replaced did not fail.
      if (Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return undefined
      return jumpFailure(Cause.squash(exit.cause))
    },
    [registry],
  )
}
