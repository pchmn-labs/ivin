import { useCallback, useEffect, useRef } from "react"
import { useRunServerCommand, type Json, type Session } from "@ivin/plugin-api/ui"

// The host returns a new `run` on each render; a stable callback keeps the effects from firing again.
const useRefresh = () => {
  const run = useRunServerCommand()
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  return useCallback((args: Json = null) => void latest.current("github.refresh", args), [])
}

export function RefreshOnFocus() {
  const refresh = useRefresh()
  useEffect(() => {
    const onFocus = () => refresh()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [refresh])
  return null
}

export function RefreshOnCardOpen({ session }: { session: Session }) {
  const refresh = useRefresh()
  useEffect(() => refresh({ sessionId: session.id }), [refresh, session.id])
  return null
}
