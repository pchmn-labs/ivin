import { RegistryContext } from "@effect/atom-react"
import { useContext, useMemo } from "react"
import { addCommandHandler } from "../../command/atoms/run-command.ts"
import type { EditorCommands } from "../adapters/editor-command-keys.ts"
import { focusAreas } from "../adapters/focus-areas.ts"
import { eventKeys } from "../rules/key.ts"
import { findCommands } from "../rules/resolve-keybindings.ts"
import { useCurrentKeybindings } from "./use-current-keybindings.ts"

export function useEditorCommands(): EditorCommands {
  const registry = useContext(RegistryContext)
  const keybindings = useCurrentKeybindings()
  // Kept while keybindings.json changes, so the editor extensions built on it are not rebuilt.
  return useMemo(
    () => ({
      commandsFor: (event: KeyboardEvent) =>
        findCommands(keybindings(), eventKeys(event), focusAreas()),
      register: (commandId: string, run: () => unknown) =>
        addCommandHandler(registry, commandId, run, null),
    }),
    [registry, keybindings],
  )
}
