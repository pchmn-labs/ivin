import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect } from "react"
import { addPluginStyle } from "../adapters/plugin-style.ts"
import { pluginStylesAtom } from "../atoms/contributions.ts"
import { reportPluginFailureAtom } from "../atoms/report-plugin-failure.ts"

type PluginStyle = { readonly pluginId: string; readonly css: string }

// Keeps the document's stylesheets in step with the active plugins' own.
export function usePluginStyles() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    const added = new Map<PluginStyle, () => void>()
    const apply = (styles: ReadonlyArray<PluginStyle>) => {
      for (const [style, remove] of added) {
        if (styles.includes(style)) continue
        remove()
        added.delete(style)
      }
      for (const style of styles) {
        if (added.has(style)) continue
        try {
          added.set(style, addPluginStyle(style.pluginId, style.css))
        } catch (error) {
          added.set(style, () => {})
          registry.set(reportPluginFailureAtom, {
            id: style.pluginId,
            reason: `Its stylesheet did not load: ${error instanceof Error ? error.message : String(error)}`,
          })
        }
      }
    }
    apply(registry.get(pluginStylesAtom))
    // Applied as the plugin activates, before its elements render, and without rendering the window.
    const unsubscribe = registry.subscribe(pluginStylesAtom, apply)
    return () => {
      unsubscribe()
      added.forEach((remove) => remove())
    }
  }, [registry])
}
