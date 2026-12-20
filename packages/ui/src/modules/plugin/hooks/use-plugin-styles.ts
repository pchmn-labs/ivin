import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useEffect, useLayoutEffect, useRef } from "react"
import { addPluginStyle } from "../adapters/plugin-style.ts"
import { pluginStylesAtom } from "../atoms/contributions.ts"
import { reportPluginFailureAtom } from "../atoms/report-plugin-failure.ts"

// Keeps the document's stylesheets in step with the active plugins' own.
export function usePluginStyles() {
  const styles = useAtomValue(pluginStylesAtom)
  const registry = useContext(RegistryContext)
  const added = useRef(new Map<(typeof styles)[number], () => void>())
  // Before paint, so the plugin's elements never show unstyled.
  useLayoutEffect(() => {
    const current = added.current
    for (const [style, remove] of current) {
      if (styles.includes(style)) continue
      remove()
      current.delete(style)
    }
    for (const style of styles) {
      if (current.has(style)) continue
      try {
        current.set(style, addPluginStyle(style.pluginId, style.css))
      } catch (error) {
        current.set(style, () => {})
        registry.set(reportPluginFailureAtom, {
          id: style.pluginId,
          reason: `Its stylesheet did not load: ${error instanceof Error ? error.message : String(error)}`,
        })
      }
    }
  }, [styles, registry])
  useEffect(
    () => () => {
      added.current.forEach((remove) => remove())
      added.current.clear()
    },
    [],
  )
}
