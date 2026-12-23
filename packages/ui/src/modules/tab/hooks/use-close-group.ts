import { RegistryContext, useAtomSet } from "@effect/atom-react"
import { tabKey, type Tab } from "@ivin/contracts/tab"
import { useCallback, useContext } from "react"
import { closingOf } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { closePageAtom } from "../atoms/close-page.ts"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { groupClosePromptAtom } from "../atoms/group-close-prompt.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { groupClosePrompt, type ClosedTogether } from "../rules/group-close-prompt.ts"
import { selectedTabKey } from "../rules/selected-tab.ts"
import { closingOfTab } from "./use-request-close-tab.ts"

export function useCloseTabs() {
  const registry = useContext(RegistryContext)
  const closeTab = useAtomSet(closeTabAtom, { mode: "promiseExit" })
  const closePage = useAtomSet(closePageAtom, { mode: "promiseExit" })
  return useCallback(
    async (tabs: ReadonlyArray<Tab>, discardEdits: boolean) => {
      // The selected one last, so the selection does not run through the others.
      const isSelected = (tab: Tab) =>
        selectedTabKey(registry.get(tabsOf(tab.projectPath).value)) === tabKey(tab)
      for (const tab of tabs.toSorted((a, b) => Number(isSelected(a)) - Number(isSelected(b)))) {
        const { projectPath } = tab
        if (tab.kind === "session") {
          await closeTab({ projectPath, sessionId: tab.sessionId, discardEdits })
          continue
        }
        const closing = closingOf(registry, pageOwner(projectPath), tab.page)
        await closePage({ projectPath, page: tab.page })
        closing?.onClose?.()
      }
    },
    [registry, closeTab, closePage],
  )
}

// Closes the tabs, after one prompt for all of them when something would be lost.
export function useRequestCloseTabs(projectPath: string) {
  const registry = useContext(RegistryContext)
  const closeTabs = useCloseTabs()
  return useCallback(
    async (closed: ClosedTogether, tabs: ReadonlyArray<Tab>) => {
      const closings = await Promise.all(
        tabs.flatMap((tab) =>
          tab.kind === "session" ? [closingOfTab(registry, projectPath, tab.sessionId)] : [],
        ),
      )
      // A session not loaded yet cannot tell what closing it loses.
      const loaded = closings.filter((closing) => closing !== null)
      if (loaded.length < closings.length) return
      const asking = tabs.flatMap((tab) => {
        if (tab.kind !== "page") return []
        const confirmation = closingOf(registry, pageOwner(projectPath), tab.page)?.confirmation
        return confirmation == null ? [] : [confirmation.title]
      })
      const text = groupClosePrompt(closed, loaded, asking)
      if (text === null) return closeTabs(tabs, false)
      registry.set(groupClosePromptAtom, { tabs, text, open: true })
    },
    [registry, closeTabs, projectPath],
  )
}

export function useRequestCloseGroup(projectPath: string) {
  const registry = useContext(RegistryContext)
  const requestClose = useRequestCloseTabs(projectPath)
  return useCallback(
    async (groupId: string) => {
      const bar = registry.get(tabsOf(projectPath).value)
      const group = bar.groups.find(({ id }) => id === groupId)
      if (group === undefined) return
      const tabs = bar.tabs.filter((tab) => group.keys.includes(tabKey(tab)))
      await requestClose({ name: group.name }, tabs)
    },
    [registry, requestClose, projectPath],
  )
}
