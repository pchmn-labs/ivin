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
  const inTurn =
    session !== undefined &&
    session.turn === agentTurn?.turn &&
    (session.status === "working" || session.status === "waiting")
  const shown = action !== null || inTurn
  return useMemo(() => (shown ? { action } : null), [shown, action])
}
