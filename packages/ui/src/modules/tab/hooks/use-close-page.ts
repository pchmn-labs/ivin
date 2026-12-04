import { RegistryContext, useAtomSet } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import { useContext } from "react"
import { closeAfterConfirming } from "../../view/atoms/confirm-closing.ts"
import { pageOwner } from "../../view/atoms/view-lives.ts"
import { closePageAtom } from "../atoms/close-page.ts"

export function useClosePage(projectPath: string) {
  const registry = useContext(RegistryContext)
  const closePage = useAtomSet(closePageAtom)
  return (page: SubView) =>
    closeAfterConfirming(registry, pageOwner(projectPath), page, () =>
      closePage({ projectPath, page }),
    )
}
