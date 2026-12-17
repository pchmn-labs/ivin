import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { OpenAppContext, type OpenApp } from "./hooks/use-open-app.ts"
import { useAppLive } from "./hooks/use-app-live.ts"
import { appViewParams } from "./rules/app-params.ts"
import { AppDot } from "./ui/app-dot.tsx"
import { OpenMiniAppCommand } from "./ui/open-mini-app.tsx"

const MiniAppList = lazy(() =>
  import("./ui/mini-app-list.tsx").then((m) => ({ default: m.MiniAppList })),
)
const MiniAppView = lazy(() =>
  import("./ui/mini-app-view.tsx").then((m) => ({ default: m.MiniAppView })),
)

export const activate = defineUi((ctx) => {
  const openApp: OpenApp = (appId, project, folder) =>
    void ctx.views
      .openOutsideSession("mini-apps/app", appViewParams(appId, project, folder))
      .then((failure) => failure && ctx.notify({ message: failure.text }))
  ctx.views.register("apps", {
    component: () => (
      <OpenAppContext value={openApp}>
        <MiniAppList />
      </OpenAppContext>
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
      <OpenAppContext value={openApp}>
        <OpenMiniAppCommand />
      </OpenAppContext>
    ),
    { name: "commands" },
  )
})
