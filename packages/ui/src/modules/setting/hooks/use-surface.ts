import { useAtomValue } from "@effect/atom-react"
import { defaultSettings } from "@ivin/contracts/setting"
import { AsyncResult } from "effect/reactivity"
import { useLayoutEffect } from "react"
import { readStoredSurface, showSurface, storeSurface } from "../adapters/surface.ts"
import { watchedSettingsAtom } from "../atoms/settings.ts"

// Called once, by the window. Until the settings arrive, the surface of the last launch, so it does not flash.
export function useApplySurface() {
  const result = useAtomValue(watchedSettingsAtom)
  const surface = AsyncResult.isSuccess(result)
    ? result.value.settings.window.surface
    : (readStoredSurface() ?? defaultSettings.window.surface)
  useLayoutEffect(() => {
    showSurface(surface)
    storeSurface(surface)
  }, [surface])
}
