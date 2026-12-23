import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { MiniAppTheme } from "@ivin/contracts/mini-app"
import { defaultSettings } from "@ivin/contracts/setting"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { useThemeVersion } from "../../../core/theme/use-theme-version.ts"
import { readStoredSurface } from "../../setting/adapters/surface.ts"
import { watchedSettingsAtom } from "../../setting/atoms/settings.ts"
import { readTheme } from "../adapters/theme.ts"
import {
  miniAppCommandsAtom,
  miniAppWindowRequestsAtom,
  setMiniAppThemeAtom,
} from "../atoms/mini-app-channel.ts"

const DARK = "(prefers-color-scheme: dark)"

const subscribeToOsScheme = (onChange: () => void) => {
  const query = matchMedia(DARK)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

// Called once, by the window, after the hooks that apply the surface, the colour scheme and the themes.
export function useMiniAppChannel() {
  useAtomMount(miniAppWindowRequestsAtom)
  useAtomMount(miniAppCommandsAtom)

  const result = useAtomValue(watchedSettingsAtom)
  const window_ = AsyncResult.isSuccess(result) ? result.value.settings.window : null
  const surface = window_?.surface ?? readStoredSurface() ?? defaultSettings.window.surface
  const setting = window_?.colorScheme ?? defaultSettings.window.colorScheme
  const osDark = useSyncExternalStore(subscribeToOsScheme, () => matchMedia(DARK).matches)
  const colorScheme: MiniAppTheme["colorScheme"] =
    setting === "system" ? (osDark ? "dark" : "light") : setting

  const themeVersion = useThemeVersion()
  const setTheme = useAtomSet(setMiniAppThemeAtom)
  // A restarted server comes with a new client layer and knows no theme yet.
  const client = useAtomValue(serverClientLayerAtom)
  const last = useRef<{ key: string; client: unknown } | null>(null)
  useEffect(() => {
    const theme = readTheme(surface, colorScheme)
    const key = JSON.stringify(theme)
    if (last.current?.key === key && last.current.client === client) return
    last.current = { key, client }
    setTheme(theme)
  }, [surface, colorScheme, osDark, themeVersion, setTheme, client])
}
