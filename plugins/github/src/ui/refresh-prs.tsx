import { useEffect } from "react"
import type { Session } from "@ivin/plugin-api/ui"
import { useRefreshPrs } from "../hooks/use-refresh-prs.ts"

// Rendered in the header of each session on screen: the focus reads only those sessions' PRs.
export function RefreshOnFocus({ session }: { session: Session }) {
  const refresh = useRefreshPrs()
  useEffect(() => {
    const onFocus = () => refresh({ sessionId: session.id })
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [refresh, session.id])
  return null
}

export function RefreshOnCardOpen({ session }: { session: Session }) {
  const refresh = useRefreshPrs()
  useEffect(() => refresh({ sessionId: session.id }), [refresh, session.id])
  return null
}
