import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { usePageLive } from "./hooks/use-page-live.ts"
import { hostTitle } from "./rules/page-title.ts"

const PageView = lazy(() => import("./ui/page-view.tsx").then((m) => ({ default: m.PageView })))

export const activate = defineUi((ctx) => {
  ctx.views.register("page", {
    component: PageView,
    useLive: usePageLive,
    title: ({ url }) => hostTitle(url),
  })
})
