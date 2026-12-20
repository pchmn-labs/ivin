import { RegistryContext, useAtomSet } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import type { Tab } from "@ivin/contracts/tab"
import { useCallback, useContext } from "react"
import { unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { isAgentBusy } from "../../session/rules/is-running.ts"
import { settingsAtom } from "../../setting/atoms/settings.ts"
import { busyTerminalTitles } from "../../terminal/atoms/busy-terminals.ts"
import { closeAfterConfirming } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { closePageAtom } from "../atoms/close-page.ts"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { tabClosePromptAtom } from "../atoms/tab-close-prompt.ts"
import { needsClosePrompt, type TabClosing } from "../rules/close-prompt.ts"

export const closingOfTab = async (
  registry: AtomRegistry.AtomRegistry,
  projectPath: string,
  sessionId: string,
): Promise<TabClosing | null> => {
  const session = registry.get(sessionsOf(projectPath).item(sessionId))
  if (!session) return null
  return {
    sessionTitle: session.title,
    stopsAgent: registry.get(settingsAtom).tabs.stopAgentOnClose && isAgentBusy(session.status),
    unsaved: registry.get(unsavedPathsOf(sessionId)),
    busyTerminals: await busyTerminalTitles(registry, sessionId),
  }
}

// Closes the tab, or asks first: a session tab through the tab bar's prompt, a page through its view's own.
export function useRequestCloseTab() {
  const registry = useContext(RegistryContext)
  const closeTab = useAtomSet(closeTabAtom)
  const closePage = useAtomSet(closePageAtom)
  return useCallback(
    async (tab: Tab) => {
      const { projectPath } = tab
      if (tab.kind === "page") {
        await closeAfterConfirming(registry, pageOwner(projectPath), tab.page, () =>
          closePage({ projectPath, page: tab.page }),
        )
        return
      }
      const closing = await closingOfTab(registry, projectPath, tab.sessionId)
      if (closing === null) return
      if (needsClosePrompt(closing))
        registry.set(tabClosePromptAtom, {
          projectPath,
          sessionId: tab.sessionId,
          closing,
          open: true,
        })
      else closeTab({ projectPath, sessionId: tab.sessionId })
    },
    [registry, closeTab, closePage],
  )
}
