import type { AtomRegistry } from "effect/reactivity"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { settingsWithPluginsAtom } from "../../setting/atoms/settings.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { selectedSessionIdAtom } from "../../tab/atoms/selected-session-id.ts"
import type { SubView } from "@ivin/contracts/tab"
import { openSessionsAtom } from "../../session/atoms/open-sessions.ts"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { subViewKey } from "../../tab/rules/sub-views.ts"
import { runOpenView } from "../../view/atoms/open-view.ts"
import { dialogViewOf, sheetViewsOf } from "../../view/atoms/overlay-views.ts"
import { declaredViewsAtom } from "../../view/atoms/registered-views.ts"
import { liveKey, viewAddressesAtom } from "../../view/atoms/view-lives.ts"
import {
  BROWSER_PLUGIN,
  BROWSER_VIEW,
  LINK_RULES,
  OPEN_LINKS_IN,
  linkPlace,
  linkViewParams,
  type LinkSettings,
  type ShownPage,
} from "../rules/web-link.ts"

export interface WebLink {
  readonly url: string
  // The session whose tab or card the link was clicked in; the session on screen when null.
  readonly sessionId: string | null
  readonly otherPlace: boolean
}

export const openWebLink = async (
  registry: AtomRegistry.AtomRegistry,
  { url, sessionId, otherPlace }: WebLink,
  // Null once opened, else why not.
  openInDefaultBrowser: (url: string) => Promise<string | null>,
) => {
  const place = linkPlace(linkSettings(registry), url, otherPlace)
  const onScreen = registry.get(selectedSessionIdAtom)
  const target = sessionId ?? onScreen
  const browserView = registry.get(declaredViewsAtom).some((view) => view.id === BROWSER_VIEW)
  // With no session to open it beside, or the browser plugin turned off, the link has one place left.
  if (place === "ivin" && target !== null && browserView) {
    const failure = await runOpenView(
      registry,
      {
        sessionId: target,
        view: BROWSER_VIEW,
        params: linkViewParams(shownPages(registry, target), url, () => crypto.randomUUID()),
      },
      (error) => openViewFailure(error, BROWSER_VIEW),
    )
    if (failure !== undefined) return notify({ message: failure.text })
    if (target !== onScreen) registry.set(openTabAtom, { sessionId: target })
    return
  }
  if ((await openInDefaultBrowser(url)) !== null)
    notify({ message: `Could not open ${url} in the default browser.` })
}

// A link a page opens in a new window stays in that page unless a rule sends it out.
export const openPageWindowLink = async (
  registry: AtomRegistry.AtomRegistry,
  url: string,
  stayInPage: () => void,
  openInDefaultBrowser: (url: string) => Promise<string | null>,
) => {
  if (linkPlace(linkSettings(registry), url, false) === "ivin") return stayInPage()
  if ((await openInDefaultBrowser(url)) !== null)
    notify({ message: `Could not open ${url} in the default browser.` })
}

export const linkSettings = (registry: AtomRegistry.AtomRegistry): LinkSettings => {
  const browser = registry.get(settingsWithPluginsAtom).plugins[BROWSER_PLUGIN]
  return { openLinksIn: browser?.[OPEN_LINKS_IN], linkRules: browser?.[LINK_RULES] }
}

const shownPages = (registry: AtomRegistry.AtomRegistry, sessionId: string): Array<ShownPage> => {
  const session = registry.get(openSessionsAtom).find((s) => s.id === sessionId)
  if (session === undefined) return []
  const { workingFolder } = session
  const dialog = registry.get(dialogViewOf(sessionId, workingFolder))
  const views: ReadonlyArray<SubView> = [
    ...registry.get(subViewsOf(sessionId, workingFolder).value).subViews,
    ...registry.get(sheetViewsOf(sessionId, workingFolder)).views,
    ...(dialog === null ? [] : [dialog]),
  ]
  const addresses = registry.get(viewAddressesAtom)
  // A view not shown since the window loaded has no known address, and its opening one may be stale.
  return views.flatMap((view) => {
    const address = addresses.get(liveKey(sessionId, subViewKey(view)))
    return view.view === BROWSER_VIEW && address !== undefined
      ? [{ params: view.params, address }]
      : []
  })
}
