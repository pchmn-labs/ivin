import { lazy, type ReactNode } from "react"
import { defineUi, useOpenMiniAppWindow, type UiContext } from "@ivin/plugin-api/ui"
import { OpenAppContext, type OpenApp } from "./hooks/use-open-app.ts"
import { useAppLive } from "./hooks/use-app-live.ts"
import { askWindowTrust } from "./hooks/use-window-trust.ts"
import { appViewParams } from "./rules/app-params.ts"
import { editRunFolder, waitsForTrust } from "./rules/app-run.ts"
import { AppDot } from "./ui/app-dot.tsx"
import { OpenMiniAppCommand } from "./ui/open-mini-app.tsx"
import { WindowTrust } from "./ui/window-trust.tsx"

const MiniAppList = lazy(() =>
  import("./ui/mini-app-list.tsx").then((m) => ({ default: m.MiniAppList })),
)
const MiniAppView = lazy(() =>
  import("./ui/mini-app-view.tsx").then((m) => ({ default: m.MiniAppView })),
)

function OpenAppProvider({ ctx, children }: { ctx: UiContext; children: ReactNode }) {
  const openWindow = useOpenMiniAppWindow()
  const openApp: OpenApp = (app, project, { folder, where } = {}) => {
    if ((where ?? (app.display === "window" ? "window" : "tab")) === "tab")
      return void ctx.views
        .openOutsideSession("mini-apps/app", appViewParams(app.id, project, folder))
        .then((failure) => failure && ctx.notify({ message: failure.text }))
    // A window outlives the edit mode it opened on: it keeps the folder it was opened from.
    const runFolder = folder ?? editRunFolder(app)
    const failure = openWindow(app.id, project === "" ? null : project, runFolder)
    if (failure !== undefined) return ctx.notify({ message: failure.text })
    if (waitsForTrust(app)) askWindowTrust({ appId: app.id, project, folder: runFolder })
  }
  return <OpenAppContext value={openApp}>{children}</OpenAppContext>
}

export const activate = defineUi((ctx) => {
  ctx.views.register("apps", {
    component: () => (
      <OpenAppProvider ctx={ctx}>
        <MiniAppList />
      </OpenAppProvider>
    ),
  })
  ctx.views.register("app", {
    component: MiniAppView,
    useLive: useAppLive,
    icon: (params) => <AppDot params={params} />,
  })
  ctx.commands.register("mini-apps.show", {
    title: "Mini-apps",
    run: () =>
      ctx.views.openOutsideSession("mini-apps/apps", {}).then((failure) => {
        if (failure) ctx.notify({ message: failure.text })
      }),
  })
  ctx.commands.register("mini-apps.open", { title: "Open mini-app…" })
  ctx.slots.add(
    "window.overlay",
    () => (
      <OpenAppProvider ctx={ctx}>
        <OpenMiniAppCommand />
        <WindowTrust />
      </OpenAppProvider>
    ),
    { name: "commands" },
  )
})
