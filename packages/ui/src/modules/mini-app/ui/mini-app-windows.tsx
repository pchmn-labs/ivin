import { useAtomValue } from "@effect/atom-react"
import { miniAppTile } from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useState } from "react"
import type { DesktopMiniAppWindow } from "../../../core/desktop-bridge.ts"
import { miniAppWindowsBridge } from "../adapters/mini-app-windows.ts"
import { themeColors } from "../adapters/theme-colors.ts"
import { miniAppsOf } from "../atoms/watch-mini-apps.ts"
import { useMiniAppRun } from "../hooks/use-mini-app-run.ts"
import { windowStateOf } from "../rules/window-state.ts"

// The status page is drawn in the theme's colours, which follow the light or dark scheme.
function useColorScheme() {
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches)
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)")
    const change = () => setDark(query.matches)
    query.addEventListener("change", change)
    return () => query.removeEventListener("change", change)
  }, [])
  return dark
}

// Holds the window's run while it is open, and tells the desktop app what the window shows.
function MiniAppWindowHolder({ window: entry }: { window: DesktopMiniAppWindow }) {
  const listing = useAtomValue(miniAppsOf(entry.project))
  const loaded = AsyncResult.isSuccess(listing)
  const app = loaded ? listing.value.apps.find((one) => one.id === entry.appId) : undefined
  // As a tab does, a window opened without a folder follows the edit-mode run while there is one.
  const folder = entry.folder ?? app?.runs.find((one) => one.sessionId !== null)?.folder
  const { run, failure } = useMiniAppRun(
    entry.appId,
    folder,
    app?.trust === "trusted",
    app === undefined
      ? undefined
      : JSON.stringify([app.hash, app.trust, app.permissionsChanged, app.runs]),
    entry.project ?? undefined,
  )
  const { url, line, tone, busy } = windowStateOf({
    app,
    loaded,
    unlisted: AsyncResult.isFailure(listing),
    run,
    failure,
  })
  const dark = useColorScheme()
  const name = app?.name ?? "Mini-app"
  const { letter, hue } = miniAppTile({ id: entry.appId, name, accent: app?.accent })
  useEffect(() => {
    const { colors, font } = themeColors(hue)
    miniAppWindowsBridge()?.show(entry.key, {
      ...(url !== null && { url }),
      status: { name, letter, line, tone, busy, colors, font },
    })
  }, [entry.key, url, name, letter, hue, line, tone, busy, dark])
  return null
}

export function MiniAppWindows() {
  const [windows, setWindows] = useState<ReadonlyArray<DesktopMiniAppWindow>>([])
  useEffect(() => {
    const bridge = miniAppWindowsBridge()
    if (bridge === null) return
    let changed = false
    const stop = bridge.onChange((all) => {
      changed = true
      setWindows(all)
    })
    // The windows a reload of this window found open, unless one opened or closed since.
    void bridge.list().then((all) => {
      if (!changed) setWindows(all)
    })
    return stop
  }, [])
  return windows.map((window) => <MiniAppWindowHolder key={window.key} window={window} />)
}
