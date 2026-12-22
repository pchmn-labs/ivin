import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { useRef } from "react"
import { setPluginEnabledOf, type PluginSwitch } from "../atoms/set-plugin-enabled.ts"

export function useSetPluginEnabled(id: string) {
  const result = useAtomValue(setPluginEnabledOf(id))
  const set = useAtomSet(setPluginEnabledOf(id))
  const last = useRef<PluginSwitch | null>(null)
  return {
    set: (change: PluginSwitch) => {
      last.current = change
      set(change)
    },
    failed: AsyncResult.isFailure(result),
    retry: () => {
      if (last.current !== null) set(last.current)
    },
  }
}
