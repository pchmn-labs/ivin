import { RegistryContext, useAtomMount } from "@effect/atom-react"
import { useCallback, useContext } from "react"
import { isMac } from "../adapters/platform.ts"
import { keybindingsOf } from "../atoms/keybindings.ts"
import type { ResolvedKeybinding } from "../rules/resolve-keybindings.ts"

// For a key handler: a key can arrive before the render that follows a keybindings.json change.
export function useCurrentKeybindings(): () => ReadonlyArray<ResolvedKeybinding> {
  const registry = useContext(RegistryContext)
  useAtomMount(keybindingsOf(isMac()))
  return useCallback(() => registry.get(keybindingsOf(isMac())), [registry])
}
