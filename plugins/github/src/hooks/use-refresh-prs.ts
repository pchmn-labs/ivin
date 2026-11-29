import { useCallback, useEffect, useRef } from "react"
import { useRunServerCommand, type Json } from "@ivin/plugin-api/ui"

// The host returns a new `run` on each render; a stable callback keeps the effects from firing again.
export const useRefreshPrs = () => {
  const run = useRunServerCommand()
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  return useCallback((args: Json = null) => void latest.current("github.refresh", args), [])
}
