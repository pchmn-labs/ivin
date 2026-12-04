import { RegistryContext, useAtomSet } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useContext } from "react"
import { closingOf, confirmViewClosing } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { closePageAtom } from "../atoms/close-page.ts"

// Closes a `page` view's tab once its close confirmation, if any, is accepted.
export function useClosePage(projectPath: string) {
  const registry = useContext(RegistryContext)
  const closePage = useAtomSet(closePageAtom)
  return async (page: SubView) => {
    const owner = pageOwner(projectPath)
    if (!(await confirmViewClosing(registry, owner, page))) return
    const closing = closingOf(registry, owner, page)
    closePage({ projectPath, page })
    closing?.onClose?.()
  }
}
