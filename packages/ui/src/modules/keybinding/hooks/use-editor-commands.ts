import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext, useEffect, useMemo, useRef } from "react"
import { addCommandHandler } from "../../command/atoms/run-command.ts"
import type { EditorCommands } from "../adapters/editor-command-keys.ts"
import { focusAreas } from "../adapters/focus-areas.ts"
import { isMac } from "../adapters/platform.ts"
import { keybindingsOf } from "../atoms/keybindings.ts"
import { eventKeys } from "../rules/key.ts"
import { findCommands } from "../rules/resolve-keybindings.ts"

export function useEditorCommands(): EditorCommands {
  const registry = useContext(RegistryContext)
  const keybindings = useAtomValue(keybindingsOf(isMac()))
  const latestKeybindings = useRef(keybindings)
  useEffect(() => {
    latestKeybindings.current = keybindings
  })
  // Kept while keybindings.json changes, so the editor extensions built on it are not rebuilt.
  return useMemo(
    () => ({
      commandsFor: (event: KeyboardEvent) =>
        findCommands(latestKeybindings.current, eventKeys(event), focusAreas()),
      register: (commandId: string, run: () => unknown) =>
        addCommandHandler(registry, commandId, run, null),
    }),
    [registry],
  )
}
