import { useAtomValue } from "@effect/atom-react"
import type { WebPageAgent } from "@ivin/plugin-api/ui"
import { useMemo } from "react"
import { openSessionOf } from "../../session/atoms/open-sessions.ts"
import { useWebPageState } from "./use-web-page-state.ts"

export function useWebPageAgent(key: string): WebPageAgent | null {
  const state = useWebPageState(key)
  const action = state?.agent ?? null
  const agentTurn = state?.agentTurn ?? null
  const session = useAtomValue(openSessionOf(agentTurn?.sessionId ?? ""))
  const inTurn = session?.turnRunning === true && session.turn === agentTurn?.turn
  // The last action lingers a moment after its call. A session not loaded yet, or behind the call's turn, says nothing of its end.
  const turnEnded =
    agentTurn !== null && session != null && !inTurn && session.turn >= agentTurn.turn
  const shown = inTurn || (action !== null && !turnEnded)
  return useMemo(() => (shown ? { action } : null), [shown, action])
}
