import { useEffect } from "react"
import { useSessions } from "@ivin/plugin-api/ui"
import type { PluginState } from "../rules/plugin-state.ts"

export function ForgetClosedSessions({ state }: { state: PluginState }) {
  const sessions = useSessions()
  useEffect(() => {
    const open = new Set(sessions.map((session) => session.id))
    // A tree key is `sessionId\nfolder`.
    for (const key of state.remembered.keys())
      if (!open.has(key.slice(0, key.indexOf("\n")))) state.remembered.delete(key)
  }, [state, sessions])
  return null
}
