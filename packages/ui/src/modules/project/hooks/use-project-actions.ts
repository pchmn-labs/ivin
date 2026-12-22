import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useContext } from "react"
import { commandsAtom } from "../../command/atoms/commands.ts"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useCommandKey } from "../../keybinding/hooks/use-key-hint.ts"
import { useProjectIconPicker } from "./use-project-icon-picker.ts"
import { useRequestCloseProject } from "./use-request-close-project.ts"

const MINI_APPS_COMMAND = "mini-apps.show"

// The menu that shows `items` calls `rememberTrigger` when it opens; render the picker with `anchor`.
export function useProjectActions(project: Project) {
  const registry = useContext(RegistryContext)
  const requestClose = useRequestCloseProject()
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()
  const archivedKey = useCommandKey("session.showArchived")
  // The plugin that owns the command can be disabled.
  const hasMiniApps = useAtomValue(commandsAtom).some((command) => command.id === MINI_APPS_COMMAND)
  return {
    anchor,
    close,
    rememberTrigger,
    items: [
      {
        label: "Archived sessions",
        ...(archivedKey !== null && { hint: archivedKey }),
        // The command also opens a closed sidebar, where the list shows.
        onSelect: () => runCommand(registry, "session.showArchived"),
      },
      {
        label: "Worktrees",
        onSelect: () => runCommand(registry, "project.showWorktrees"),
      },
      ...(hasMiniApps
        ? [{ label: "Mini-apps", onSelect: () => runCommand(registry, MINI_APPS_COMMAND) }]
        : []),
      changeIcon,
      "separator" as const,
      {
        label: `Close ${project.name}`,
        onSelect: () => requestClose(project),
      },
    ],
  }
}
