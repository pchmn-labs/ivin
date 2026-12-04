import { RegistryContext } from "@effect/atom-react"
import { useCallback, useContext } from "react"
import { closeWindowView } from "../atoms/window-view.ts"

export function useCloseWindowView() {
  const registry = useContext(RegistryContext)
  return useCallback(() => closeWindowView(registry), [registry])
}
