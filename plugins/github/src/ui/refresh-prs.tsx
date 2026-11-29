import { useEffect } from "react"
import type { Session } from "@ivin/plugin-api/ui"
import { useRefreshPrs } from "../hooks/use-refresh-prs.ts"

export function RefreshOnFocus() {
  const refresh = useRefreshPrs()
  useEffect(() => {
    const onFocus = () => refresh()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [refresh])
  return null
}

export function RefreshOnCardOpen({ session }: { session: Session }) {
  const refresh = useRefreshPrs()
  useEffect(() => refresh({ sessionId: session.id }), [refresh, session.id])
  return null
}
