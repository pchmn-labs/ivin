import { RegistryContext } from "@effect/atom-react"
import { useCallback, useContext } from "react"
import { confirmClosingAllViews } from "../atoms/confirm-closing.ts"

// Asks about every view of the session that wants asking, before a move to another working folder closes them; false when the user refuses.
export function useConfirmClosingViews(sessionId: string): () => Promise<boolean> {
  const registry = useContext(RegistryContext)
  return useCallback(() => confirmClosingAllViews(registry, sessionId), [registry, sessionId])
}
