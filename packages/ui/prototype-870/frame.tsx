// PROTOTYPE for #870, throwaway. The real app and its plugins on the tests' fake server, with one plugin more.
import { RegistryProvider } from "@effect/atom-react"
import { TooltipProvider } from "@ivin/kit"
import "@ivin/kit/theme/tokens.css"
import "@ivin/kit/theme/lit-edge.css"
import "@ivin/kit/theme/base.css"
import { createRoot } from "react-dom/client"
import { App } from "../src/app/app.tsx"
import { serverClientLayerAtom } from "../src/core/server-client.ts"
import { builtinPlugins } from "../src/core/test-builtin-plugins.ts"
import { syncLoops } from "../src/core/theme/sync-loops.ts"
import { playTurn, serverFor } from "./session.ts"
import { endTurn, setDone } from "./todos.ts"
import { activate } from "./plugin.tsx"
import type { Case } from "./variants.ts"

const query = new URLSearchParams(location.search)
const shown = (query.get("case") ?? "working") as Case
const theme = query.get("theme") === "dark" ? "dark" : "light"
document.documentElement.dataset["theme"] = `forest-${theme}`
syncLoops()

const server = serverFor(shown, theme)
if (shown === "live") playTurn(server, setDone, endTurn)

const plugins = [...builtinPlugins, { manifest: { id: "todo-prototype" }, activate }]
createRoot(document.getElementById("root")!).render(
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <TooltipProvider>
      <App plugins={plugins} />
    </TooltipProvider>
  </RegistryProvider>,
)

if (shown === "subagent") {
  const clicks = ['[data-testid="background-line"]', '[data-testid="task-details"]']
  const timer = setInterval(() => {
    const next = document.querySelector<HTMLElement>(clicks[0]!)
    if (next === null) return
    next.click()
    clicks.shift()
    if (clicks.length === 0) clearInterval(timer)
  }, 150)
}

// Keys pressed in the app reach the picker, which lives in the page around it.
addEventListener("keydown", (event) => {
  const target = event.target as HTMLElement
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return
  parent.postMessage({ key: event.key }, location.origin)
})
