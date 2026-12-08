import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { usePageLive } from "./hooks/use-page-live.ts"
import { hostTitle } from "./rules/page-title.ts"
import { NewPageCommand } from "./ui/new-page.tsx"

const PageView = lazy(() => import("./ui/page-view.tsx").then((m) => ({ default: m.PageView })))

export const activate = defineUi((ctx) => {
  ctx.views.register("page", {
    component: PageView,
    useLive: usePageLive,
    title: ({ url }) => hostTitle(url),
  })
  ctx.commands.register("browser.newPage", { title: "New web page", run: () => undefined })
  ctx.slots.add("window.overlay", () => <NewPageCommand notify={ctx.notify} />, {
    name: "commands",
  })
  ctx.views.addLauncher({ title: "Web page", icon: "globe", command: "browser.newPage" })
})
