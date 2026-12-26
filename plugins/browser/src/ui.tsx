import { lazy } from "react"
import { defineUi } from "@ivin/plugin-api/ui"
import { usePageLive } from "./hooks/use-page-live.ts"
import { hostTitle } from "./rules/page-title.ts"
import { TOOL_WORDS } from "./rules/tool-words.ts"
import { NewPageCommand } from "./ui/new-page.tsx"

const PageView = lazy(() => import("./ui/page-view.tsx").then((m) => ({ default: m.PageView })))

export const activate = defineUi((ctx) => {
  ctx.views.register("page", {
    component: PageView,
    useLive: usePageLive,
    title: ({ url }) => hostTitle(url),
  })
  for (const [name, words] of Object.entries(TOOL_WORDS)) ctx.agentTools.describe(name, words)
  ctx.commands.register("browser.newPage", { title: "New web page" })
  ctx.slots.add("window.overlay", () => <NewPageCommand notify={ctx.notify} />, {
    name: "commands",
  })
  ctx.views.addLauncher({ title: "Browser", icon: "globe", command: "browser.newPage" })
})
