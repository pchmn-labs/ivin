import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useContext } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useCommandKeys } from "../../keybinding/hooks/use-key-hint.ts"
import { viewLaunchersAtom } from "../atoms/view-launchers.ts"

// The "+" of the sub-view row; with no plugin contributing a launcher there is no button.
export function ViewLauncherMenu() {
  const registry = useContext(RegistryContext)
  const launchers = useAtomValue(viewLaunchersAtom)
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
          icon: launcher.icon,
          onSelect: () => void runCommand(registry, launcher.command),
          ...(key !== null && { hint: key.label }),
        }
      })}
    />
  )
}
