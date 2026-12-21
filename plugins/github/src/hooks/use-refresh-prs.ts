import { useCallback } from "react"
import { useRunServerCommand, type Json } from "@ivin/plugin-api/ui"

export const useRefreshPrs = () => {
  const run = useRunServerCommand()
  return useCallback((args: Json = null) => void run("github.refresh", args), [run])
}
