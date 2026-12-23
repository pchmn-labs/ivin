import { RegistryContext, useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import { tabKey } from "@ivin/contracts/tab"
import { useContext } from "react"
import { TabBarHistoryKeys } from "../../../app/host-frame-components.tsx"
import { FirstContribution } from "../../../app/slot-renderer.tsx"
import { useCommandHandler, useCommandHandlers } from "../../command/hooks/use-command-handler.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { useStartSession } from "../../session/hooks/use-start-session.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { OwnedViewLives } from "../../view/ui/view-lives.tsx"
import { tabsOf } from "../atoms/list-tabs.ts"
import { openPageAtom } from "../atoms/open-page.ts"
import { openTabAtom } from "../atoms/open-tab.ts"
import { reorderTabsAtom } from "../atoms/reorder-tabs.ts"
import { useGroupCommands } from "../hooks/use-group-commands.ts"
import { useTabSelectionEnd } from "../hooks/use-tab-selection.ts"
import { useRequestCloseTab } from "../hooks/use-request-close-tab.ts"
import { groupedKeysOf } from "../rules/grouped-bar.ts"
import { moveBy } from "../rules/move-in-groups.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import {
  GO_TO_TAB_NUMBERS,
  goToTabCommand,
  tabToSelect,
  type TabTarget,
} from "../rules/tab-to-select.ts"
import { GroupClosePrompt } from "./group-close-prompt.tsx"
import { TabClosePrompt } from "./tab-close-prompt.tsx"

// What the tab bar does whatever draws it: the tab commands, the close prompt and the pages' lives.
function TabBarModel({ projectPath }: { projectPath: string }) {
  useAtomMount(sessionsOf(projectPath).ids)
  const registry = useContext(RegistryContext)
  const bar = useAtomValue(tabsOf(projectPath).value)
  const { tabs } = bar
  const selectedKey = selectedTabKey(bar)
  const keys = tabs.map(tabKey)
  const selected = tabs.find((tab) => tabKey(tab) === selectedKey)
  const reorder = useAtomSet(reorderTabsAtom)
  const openTab = useAtomSet(openTabAtom)
  const openPage = useAtomSet(openPageAtom)
  const requestClose = useRequestCloseTab()
  const startSession = useStartSession()
  const { tabs: tabSettings } = useAtomValue(settingsAtom)

  const step = (by: -1 | 1) => {
    if (selectedKey === null) return
    const next = moveBy(groupedKeysOf(bar), selectedKey, by)
    if (next !== null) reorder({ projectPath, keys: next })
  }
  const selectTab = (target: TabTarget) => {
    const index = tabToSelect(keys.length, keys.indexOf(selectedKey ?? ""), target)
    const tab = index === null ? undefined : tabs[index]
    if (tab?.kind === "session") openTab({ sessionId: tab.sessionId })
    else if (tab?.kind === "page") openPage({ projectPath, page: tab.page })
  }
  const newTabAfter =
    tabSettings.newTabPosition === "afterCurrent" ? (selectedKey ?? undefined) : undefined
  useCommandHandlers({
    "tab.moveLeft": () => step(-1),
    "tab.moveRight": () => step(1),
    "tab.new": () => void startSession(projectPath, { after: newTabAfter }),
    "tab.next": () => selectTab({ by: 1 }),
    "tab.previous": () => selectTab({ by: -1 }),
    "tab.goToLast": () => selectTab("last"),
    ...Object.fromEntries(
      GO_TO_TAB_NUMBERS.map((n) => [goToTabCommand(n), () => selectTab({ at: n - 1 })]),
    ),
  })
  useGroupCommands(projectPath)
  useTabSelectionEnd(projectPath)
  useCommandHandler(
    "tab.close",
    () => void (selected !== undefined && requestClose(selected)),
    () =>
      selected?.kind === "page" ||
      (selected?.kind === "session" &&
        registry.get(sessionsOf(projectPath).item(selected.sessionId)) !== undefined),
  )

  const pages = tabs.flatMap((tab) => (tab.kind === "page" ? [tab.page] : []))
  return (
    <>
      <TabClosePrompt />
      <GroupClosePrompt />
      <OwnedViewLives owner={pageOwner(projectPath)} sessionId={null} views={pages} />
    </>
  )
}

// The tab bar's row comes from the `tabBar.body` contribution, the `default-tab-bar` plugin's unless one replaces it.
export function TabBar({ projectPath }: { projectPath: string }) {
  return (
    <>
      <FirstContribution slot="tabBar.body" />
      <TabBarModel projectPath={projectPath} />
      <TabBarHistoryKeys projectPath={projectPath} />
    </>
  )
}
