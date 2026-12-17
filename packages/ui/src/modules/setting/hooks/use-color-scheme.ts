import { useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { useEffect } from "react"
import { showColorScheme } from "../adapters/color-scheme.ts"
import { watchedSettingsAtom } from "../atoms/settings.ts"

// Called once, by the window. Until the settings arrive, the desktop app keeps the scheme it read at launch.
export function useApplyColorScheme() {
  const result = useAtomValue(watchedSettingsAtom)
  const scheme = AsyncResult.isSuccess(result) ? result.value.settings.window.colorScheme : null
  useEffect(() => {
    if (scheme !== null) showColorScheme(scheme)
  }, [scheme])
}
