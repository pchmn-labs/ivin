import { pageTabKey, type Tab } from "@ivin/contracts/tab"
import type { Tab as ApiTab } from "@ivin/plugin-api/ui"

export const apiTab = (tab: Tab): ApiTab =>
  tab.kind === "session"
    ? { projectPath: tab.projectPath, sessionId: tab.sessionId }
    : { projectPath: tab.projectPath, view: tab.page.view, params: tab.page.params }

export const apiTabKey = (tab: ApiTab) =>
  "sessionId" in tab ? tab.sessionId : pageTabKey({ view: tab.view, params: tab.params })
