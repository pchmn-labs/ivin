import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext } from "react"
import { IconButton, Menu } from "@ivin/kit"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useCommandKeys } from "../../keybinding/hooks/use-key-hint.ts"
import { shownViewLaunchersAtom } from "../atoms/view-launchers.ts"

// The "+" of the sub-view row; with no plugin contributing a launcher there is no button.
export function ViewLauncherMenu() {
  const registry = useContext(RegistryContext)
  const launchers = useAtomValue(shownViewLaunchersAtom)
  const keyOf = useCommandKeys()
  if (launchers.length === 0) return null
  return (
    <Menu
      align="end"
      trigger={<IconButton icon="plus" label="Open a view" tooltip="Open a view" size="sm" />}
      items={launchers.map((launcher) => {
        const key = keyOf(launcher.command)
        return {
          label: launcher.title,
          onSelect: () => void runCommand(registry, launcher.command),
          ...(key !== null && { hint: key.label }),
        }
      })}
    />
  )
}
