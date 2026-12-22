import { useCallback } from "react"
import { useCallMethod, type MethodArgs } from "@ivin/plugin-api/ui"

export const useRefreshPrs = () => {
  const call = useCallMethod()
  return useCallback(
    (args: MethodArgs<"github.refresh"> = null) => void call("github.refresh", args),
    [call],
  )
}
