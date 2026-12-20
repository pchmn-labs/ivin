import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useCallback, useContext } from "react"
import type { UiHost } from "@ivin/plugin-api/ui"
import { tabKey } from "@ivin/contracts/tab"
import { runCommand } from "../../modules/command/atoms/run-command.ts"
import { projectsAtom } from "../../modules/project/atoms/list-projects.ts"
import { selectProjectAtom } from "../../modules/project/atoms/select-project.ts"
import { setProjectIconAtom } from "../../modules/project/atoms/set-project-icon.ts"
import { waitingCountsAtom } from "../../modules/project/atoms/waiting-counts.ts"
import { useOpenFolder } from "../../modules/project/hooks/use-open-folder.ts"
import { useRequestCloseProject } from "../../modules/project/hooks/use-request-close-project.ts"
import { projectIconFailure } from "../../modules/project/rules/failure-message.ts"
import { archivedViewOpenAtom } from "../../modules/session/atoms/archived-view.ts"
import { tabsOf } from "../../modules/tab/atoms/list-tabs.ts"
import { openPageAtom } from "../../modules/tab/atoms/open-page.ts"
import { useRequestCloseTab } from "../../modules/tab/hooks/use-request-close-tab.ts"
import { apiTabKey } from "../../modules/tab/rules/api-tab.ts"
import { updateStateAtom } from "../../modules/update/atoms/update-state.ts"
import { useContributions } from "../slot-renderer.tsx"
import { useSidebarPanel } from "../use-sidebar-panel.ts"
import { failureOf } from "./shared.ts"

export const frameHost = {
  useContributions,
  useSelectProject: () => {
    const select = useAtomSet(selectProjectAtom)
    return useCallback((projectPath: string) => select(projectPath), [select])
  },
  useOpenFolder: () => useOpenFolder().openFolder,
  useCloseProject: () => {
    const registry = useContext(RegistryContext)
    const requestClose = useRequestCloseProject()
    return useCallback(
      (projectPath: string) => {
        const project = registry
          .get(projectsAtom.value)
          .projects.find((each) => each.path === projectPath)
        if (project !== undefined) requestClose(project)
      },
      [registry, requestClose],
    )
  },
  useSetProjectIcon: () => {
    const setIcon = useAtomSet(setProjectIconAtom, { mode: "promiseExit" })
    return async (path, change) =>
      failureOf(await setIcon({ path, change }), (error) => ({
        text: projectIconFailure(error),
        retryable: false,
      }))
  },
  useWaitingCounts: () => useAtomValue(waitingCountsAtom),
  useSidebarPanel,
  useShowArchivedSessions: () => {
    const registry = useContext(RegistryContext)
    return useCallback(() => runCommand(registry, "session.showArchived"), [registry])
  },
  useArchivedSessionsShown: () => useAtomValue(archivedViewOpenAtom),
  useAvailableUpdate: () => {
    const state = useAtomValue(updateStateAtom)
    return state?.kind === "downloading" || state?.kind === "ready"
      ? { version: state.version, ready: state.kind === "ready" }
      : null
  },
  useCloseTab: () => {
    const registry = useContext(RegistryContext)
    const requestClose = useRequestCloseTab()
    return useCallback(
      (tab) => {
        const { tabs } = registry.get(tabsOf(tab.projectPath).value)
        const found = tabs.find((each) => tabKey(each) === apiTabKey(tab))
        if (found !== undefined) void requestClose(found)
      },
      [registry, requestClose],
    )
  },
  useSelectPageTab: () => {
    const openPage = useAtomSet(openPageAtom)
    return useCallback(
      (tab) =>
        openPage({ projectPath: tab.projectPath, page: { view: tab.view, params: tab.params } }),
      [openPage],
    )
  },
} satisfies Partial<UiHost>
