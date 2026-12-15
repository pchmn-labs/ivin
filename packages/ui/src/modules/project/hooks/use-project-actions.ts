import { RegistryContext } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { useContext } from "react"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useCommandKey } from "../../keybinding/hooks/use-key-hint.ts"
import { useProjectIconPicker } from "./use-project-icon-picker.ts"
import { useRequestCloseProject } from "./use-request-close-project.ts"

// The menu that shows `items` calls `rememberTrigger` when it opens; render the picker with `anchor`.
export function useProjectActions(project: Project) {
  const registry = useContext(RegistryContext)
  const requestClose = useRequestCloseProject()
  const { anchor, close, rememberTrigger, changeIcon } = useProjectIconPicker()
  const archivedKey = useCommandKey("session.showArchived")
  return {
    anchor,
    close,
    rememberTrigger,
    items: [
      {
        label: "Archived sessions",
        icon: "archive" as const,
        ...(archivedKey !== null && { hint: archivedKey }),
        // The command also opens a closed sidebar, where the list shows.
        onSelect: () => runCommand(registry, "session.showArchived"),
      },
      changeIcon,
      "separator" as const,
      {
        label: `Close ${project.name}`,
        icon: "x" as const,
        onSelect: () => requestClose(project),
      },
    ],
  }
}
