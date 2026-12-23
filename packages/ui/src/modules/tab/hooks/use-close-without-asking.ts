import { RegistryContext, useAtomSet } from "@effect/atom-react"
import type { Tab } from "@ivin/contracts/tab"
import { useContext } from "react"
import { closingOf } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { closePageAtom } from "../atoms/close-page.ts"
import { closeTabAtom } from "../atoms/close-tab.ts"
import { needsClosePrompt } from "../rules/close-prompt.ts"
import { closingOfTab } from "./use-request-close-tab.ts"

// One whose close asks first stays, the prompt asking for one tab at a time.
export function useCloseWithoutAsking(projectPath: string) {
  const registry = useContext(RegistryContext)
  const closeTabAndWait = useAtomSet(closeTabAtom, { mode: "promiseExit" })
  const closePageAndWait = useAtomSet(closePageAtom, { mode: "promiseExit" })
  return async (tabs: ReadonlyArray<Tab>) => {
    for (const tab of tabs) {
      if (tab.kind === "page") {
        const closing = closingOf(registry, pageOwner(projectPath), tab.page)
        if (closing?.confirmation != null) continue
        await closePageAndWait({ projectPath, page: tab.page })
        closing?.onClose?.()
        continue
      }
      const closing = await closingOfTab(registry, projectPath, tab.sessionId)
      if (closing !== null && !needsClosePrompt(closing))
        await closeTabAndWait({ projectPath, sessionId: tab.sessionId })
    }
  }
}
