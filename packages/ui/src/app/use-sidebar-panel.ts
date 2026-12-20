import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useCallback, useContext, useMemo } from "react"
import type { SidebarPanel } from "@ivin/plugin-api/ui"
import { contributionsAtom } from "../modules/plugin/atoms/contributions.ts"
import { shownPanel } from "../modules/plugin/rules/shown-panel.ts"
import { useVisibleContributions } from "./slot-renderer.tsx"
import { panelFocusRequestAtom, showSidebarTab, sidebarTabAtom } from "./sidebar.ts"

export function useSidebarPanel(): SidebarPanel {
  const registry = useContext(RegistryContext)
  const contributions = useAtomValue(contributionsAtom)
  const all = useMemo(
    () => contributions.filter((contribution) => contribution.slot === "sidebar.panel"),
    [contributions],
  )
  const visible = useVisibleContributions("sidebar.panel")
  const picked = useAtomValue(sidebarTabAtom)
  const focusRequested = useAtomValue(panelFocusRequestAtom)
  const show = useCallback((id: string) => showSidebarTab(registry, id), [registry])
  const takeFocusRequest = useCallback(() => registry.set(panelFocusRequestAtom, false), [registry])
  return {
    shown: shownPanel(all, visible, picked)?.id ?? null,
    show,
    focusRequested,
    takeFocusRequest,
  }
}
