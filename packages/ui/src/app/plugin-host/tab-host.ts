import { RegistryContext, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { useCallback, useContext } from "react"
import type { UiHost } from "@ivin/plugin-api/ui"
import { serverStateAtom } from "../../modules/server/atoms/server-state.ts"
import { sessionsOf } from "../../modules/session/atoms/list-sessions.ts"
import { tabsOf } from "../../modules/tab/atoms/list-tabs.ts"
import { openTabAtom } from "../../modules/tab/atoms/open-tab.ts"
import { useMoveTab } from "../../modules/tab/hooks/use-move-tab.ts"
import { useTabGroupItems } from "../../modules/tab/hooks/use-group-actions.ts"
import { useSelectionMenu } from "../../modules/tab/hooks/use-selection-menu.ts"
import { useTabSelection } from "../../modules/tab/hooks/use-tab-selection.ts"
import { useTabsReorderIn } from "../../modules/tab/hooks/use-tabs-reorder.ts"
import { apiTabKey } from "../../modules/tab/rules/api-tab.ts"
import { useDragReorder } from "../../core/components/drag-reorder/drag-reorder.ts"
import { selectedSessionIdAtom } from "../../modules/tab/atoms/selected-session-id.ts"
import { runOpenView } from "../../modules/view/atoms/open-view.ts"
import { openViewFailure } from "../../modules/tab/rules/sub-view-failure.ts"
import { useProjectPath } from "./shared.ts"

// A watch feed never succeeds, so a failure that is waiting again means it is running.
const hasFailed = (status: AsyncResult.AsyncResult<unknown, unknown> | undefined) =>
  status !== undefined && AsyncResult.isFailure(status) && !status.waiting

const useSessionListStatus = (): ReturnType<UiHost["useSessionListStatus"]> => {
  const path = useProjectPath()
  const loaded = useAtomValue(tabsOf(path).loaded)
  const tabsFailed = hasFailed(useAtomValue(tabsOf(path).status))
  const sessionsFailed = hasFailed(useAtomValue(sessionsOf(path).status))
  // A stopped server is reported by the window; the feeds start again with its new client.
  const serverRunning = useAtomValue(serverStateAtom).kind === "running"
  const retryTabs = useAtomRefresh(tabsOf(path).status)
  const retrySessions = useAtomRefresh(sessionsOf(path).status)
  return {
    loaded,
    failed: serverRunning && (tabsFailed || sessionsFailed),
    retry: () => {
      if (tabsFailed) retryTabs()
      if (sessionsFailed) retrySessions()
    },
  }
}

const useOpenView = (): ReturnType<UiHost["useOpenView"]> => {
  const registry = useContext(RegistryContext)
  return useCallback(
    (sessionId, view, params, options) =>
      runOpenView(registry, { sessionId, view, params, placement: options?.placement }, (error) =>
        openViewFailure(error, view),
      ),
    [registry],
  )
}

const useSelectedSessionId: UiHost["useSelectedSessionId"] = () =>
  useAtomValue(selectedSessionIdAtom)

const useTabs: UiHost["useTabs"] = () => useAtomValue(tabsOf(useProjectPath()).apiTabs)

const useTabGroups: UiHost["useTabGroups"] = () => useAtomValue(tabsOf(useProjectPath()).apiGroups)

const useTabsReorder: UiHost["useTabsReorder"] = (options) =>
  useTabsReorderIn(useProjectPath(), options)

const useTabGroupMenu: UiHost["useTabGroupMenu"] = (tab) =>
  useTabGroupItems(tab.projectPath, [apiTabKey(tab)], "list")

const useHostTabSelection: UiHost["useTabSelection"] = () => {
  const projectPath = useProjectPath()
  const { keys, click, end } = useTabSelection(projectPath)
  const tabs = useTabs().filter((tab) => keys.includes(apiTabKey(tab)))
  const menu = useSelectionMenu(projectPath, keys, "list")
  return {
    tabs,
    click: (tab, event, drawn) => click(apiTabKey(tab), event, drawn.map(apiTabKey)),
    end,
    menu,
  }
}

const useOpenTab: UiHost["useOpenTab"] = () => {
  const openTab = useAtomSet(openTabAtom)
  return (sessionId) => openTab({ sessionId })
}

const useHostMoveTab: UiHost["useMoveTab"] = () => {
  const move = useMoveTab(useProjectPath())
  return (tab, target, placement) => move(apiTabKey(tab), apiTabKey(target), placement)
}

export const tabHost = {
  useSelectedSessionId,
  useTabs,
  useTabGroups,
  useTabsReorder,
  useTabGroupMenu,
  useTabSelection: useHostTabSelection,
  useSessionListStatus,
  useOpenTab,
  useMoveTab: useHostMoveTab,
  useDragReorder,
  useOpenView,
} satisfies Partial<UiHost>
