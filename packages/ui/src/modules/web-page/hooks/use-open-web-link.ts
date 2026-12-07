import { RegistryContext } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import { useCallback, useContext } from "react"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { settingsWithPluginsAtom } from "../../setting/atoms/settings.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { selectedSessionIdAtom } from "../../tab/atoms/selected-session-id.ts"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { declaredViewsAtom } from "../../view/atoms/registered-views.ts"
import { openInDefaultBrowser } from "../adapters/open-external.ts"
import { BROWSER_PLUGIN, BROWSER_VIEW, OPEN_LINKS_IN, linkPlace } from "../rules/web-link.ts"

export interface WebLink {
  readonly url: string
  // The session whose tab or card the link was clicked in; the session on screen when null.
  readonly sessionId: string | null
  readonly otherPlace: boolean
}

export const openWebLink = async (
  registry: AtomRegistry.AtomRegistry,
  { url, sessionId, otherPlace }: WebLink,
) => {
  const setting = registry.get(settingsWithPluginsAtom).plugins[BROWSER_PLUGIN]?.[OPEN_LINKS_IN]
  const onScreen = registry.get(selectedSessionIdAtom)
  const target = sessionId ?? onScreen
  const browserView = registry.get(declaredViewsAtom).some((view) => view.id === BROWSER_VIEW)
  // With no session to open it beside, or the browser plugin turned off, the link has one place left.
  if (linkPlace(setting, otherPlace) === "ivin" && target !== null && browserView) {
    const failure = await runOpenView(
      registry,
      { sessionId: target, view: BROWSER_VIEW, params: { url } },
      (error) => openViewFailure(error, BROWSER_VIEW),
    )
    if (failure !== undefined) return notify({ message: failure.text })
    if (target !== onScreen) registry.set(openTabAtom, { sessionId: target })
    return
  }
  if ((await openInDefaultBrowser(url)) !== null)
    notify({ message: `Could not open ${url} in the default browser.` })
}

export function useOpenWebLink() {
  const registry = useContext(RegistryContext)
  return useCallback((link: WebLink) => void openWebLink(registry, link), [registry])
}
