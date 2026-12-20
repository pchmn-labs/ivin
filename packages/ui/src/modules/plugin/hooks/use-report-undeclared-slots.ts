import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useEffect, useRef } from "react"
import { contributionsAtom, declaredSlotsAtom } from "../atoms/contributions.ts"
import { reportPluginFailureAtom } from "../atoms/report-plugin-failure.ts"
import { undeclaredSlot } from "../rules/visible-contributions.ts"

// Writes once to a plugin's log each slot it adds to that no active plugin can declare.
export function useReportUndeclaredSlots(activePlugins: ReadonlyArray<string>) {
  const registry = useContext(RegistryContext)
  const contributions = useAtomValue(contributionsAtom)
  const declared = useAtomValue(declaredSlotsAtom)
  const reported = useRef(new Set<string>())
  useEffect(() => {
    const slots = new Set(declared.map((each) => each.slot))
    const active = new Set(activePlugins)
    for (const { pluginId, slot } of contributions) {
      const key = `${pluginId}\0${slot}`
      if (reported.current.has(key) || undeclaredSlot(slot, slots, active) === null) continue
      reported.current.add(key)
      registry.set(reportPluginFailureAtom, {
        id: pluginId,
        reason: `It adds to the slot ${slot}, which no plugin declares: a plugin's slot is named "<plugin id>.<name>" and listed under ivin.slots in its package.json.`,
      })
    }
  }, [contributions, declared, activePlugins, registry])
}
