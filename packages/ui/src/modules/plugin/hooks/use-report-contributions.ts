import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect } from "react"
import { contributionsAtom } from "../atoms/contributions.ts"
import { reportContributionsAtom } from "../atoms/report-contributions.ts"

// Plugins activate one after another at launch: one report per burst.
const BURST_MS = 200

// `ivin plugin spec` lists what the window's slots show.
export function useReportContributions() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = () => {
      timer = undefined
      registry.set(
        reportContributionsAtom,
        registry.get(contributionsAtom).map(({ slot, id, pluginId, order, replaces, tool }) => ({
          slot,
          id,
          pluginId,
          order,
          replaces: replaces ?? null,
          tool: tool ?? null,
        })),
      )
    }
    const schedule = () => {
      if (timer === undefined) timer = setTimeout(send, BURST_MS)
    }
    send()
    // Read without rendering, so a plugin's activation does not re-render the window.
    const stop = registry.subscribe(contributionsAtom, schedule)
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [registry])
}
