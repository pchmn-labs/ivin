// PROTOTYPE for #943, throwaway. The real settings page on the tests' fake server, with a variant put in its Agents section.
import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { TooltipProvider } from "@ivin/kit"
import "@ivin/kit/theme/tokens.css"
import "@ivin/kit/theme/lit-edge.css"
import "@ivin/kit/theme/base.css"
import { DateTime } from "effect"
import { useContext, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { App } from "../src/app/app.tsx"
import { makeFakeServer } from "../src/core/fake-server-client.ts"
import { serverClientLayerAtom } from "../src/core/server-client.ts"
import { builtinPlugins } from "../src/core/test-builtin-plugins.ts"
import { syncLoops } from "../src/core/theme/sync-loops.ts"
import { settingsPageOpenAtom, settingsSectionAtom } from "../src/modules/setting/atoms/settings-page.ts"
import { fakeRunOptions } from "../src/core/fake-server/run-options.ts"
import { VariableList } from "./list.tsx"
import { AGENTS, type Agent } from "./store.ts"
import { variantAt } from "./variants.ts"
import "./env.css"

const query = new URLSearchParams(location.search)
document.documentElement.dataset["theme"] = `forest-${query.get("theme") === "dark" ? "dark" : "light"}`
syncLoops()

const nodes = new Map<Agent, HTMLElement>()
const nodeOf = (where: Agent) => {
  const node = nodes.get(where) ?? document.createElement("li")
  node.className = "iv-settings-page__setting env-place"
  node.toggleAttribute("data-nested", true)
  nodes.set(where, node)
  return node
}
// A project's own level has no nested row, and shows no variables.
const place = () => {
  const list = document.querySelector('[data-testid="agent-defaults-claude"]')?.parentElement ?? null
  const atSettings = list?.querySelector("[data-nested]:not(.env-place)") != null
  for (const agent of AGENTS) {
    let last = list?.querySelector(`[data-testid="agent-defaults-${agent}"]`) ?? null
    while (last?.nextElementSibling?.matches("[data-nested]:not(.env-place)")) last = last.nextElementSibling
    const node = nodeOf(agent)
    if (!atSettings || last === null) node.remove()
    else if (last.nextElementSibling !== node) last.after(node)
  }
}

function Variants() {
  const registry = useContext(RegistryContext)
  const [shown, setShown] = useState({ variant: variantAt(query.get("v")), run: 0 })
  useEffect(() => {
    registry.set(settingsSectionAtom, "harnesses")
    registry.set(settingsPageOpenAtom, true)
    const observer = new MutationObserver(place)
    observer.observe(document.body, { childList: true, subtree: true })
    const onMessage = (event: MessageEvent<{ v?: string }>) => {
      if (event.source === parent && event.data.v !== undefined)
        setShown(({ run }) => ({ variant: variantAt(event.data.v!), run: run + 1 }))
    }
    addEventListener("message", onMessage)
    return () => {
      observer.disconnect()
      removeEventListener("message", onMessage)
    }
  }, [registry])
  const { variant, run } = shown
  // The page opens on the variables, below the first agent's own settings.
  useEffect(() => {
    let tries = 0
    const timer = setInterval(() => {
      const node = nodeOf("claude")
      if (node.isConnected) node.scrollIntoView({ block: "center" })
      if (node.isConnected || ++tries > 40) clearInterval(timer)
    }, 100)
    return () => clearInterval(timer)
  }, [variant, run])
  return AGENTS.map((agent) => createPortal(<VariableList key={run} agent={agent} layout={variant} />, nodeOf(agent), agent))
}

addEventListener("keydown", (event) => {
  if ((event.target as Element).closest?.("input, textarea, select, [role=group]") || event.metaKey || event.ctrlKey || event.altKey) return
  parent.postMessage({ key: event.key }, location.origin)
})

const server = makeFakeServer({
  project: { path: "/Users/lea/dev/shop", name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
  otherHarnesses: [
    { id: "opencode", runOptions: fakeRunOptions },
    { id: "agy", runOptions: fakeRunOptions },
  ],
})
createRoot(document.getElementById("root")!).render(
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <TooltipProvider>
      <App plugins={builtinPlugins} />
      <Variants />
    </TooltipProvider>
  </RegistryProvider>,
)
