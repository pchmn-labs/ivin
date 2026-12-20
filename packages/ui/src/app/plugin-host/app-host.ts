import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { Cause, Exit } from "effect"
import { useCallback, useContext } from "react"
import type { UiHost } from "@ivin/plugin-api/ui"
import { runServerCommand } from "../../modules/plugin/atoms/run-command.ts"
import { commandFailureMessage } from "../../modules/plugin/rules/command-failure.ts"
import { projectsAtom } from "../../modules/project/atoms/list-projects.ts"
import { useCommandHandler } from "../../modules/command/hooks/use-command-handler.ts"
import { runCommand } from "../../modules/command/atoms/run-command.ts"
import { useKeyHint } from "../../modules/keybinding/hooks/use-key-hint.ts"
import { settingsWithPluginsAtom } from "../../modules/setting/atoms/settings.ts"
import { useKeepWebPage } from "../../modules/web-page/hooks/use-keep-web-page.ts"

export const appHost = {
  useProjects: () => useAtomValue(projectsAtom.value),
  useRunServerCommand: () => {
    const registry = useContext(RegistryContext)
    return async (command, args = null) => {
      const exit = await runServerCommand(registry, command, args)
      return Exit.isSuccess(exit)
        ? { value: exit.value as never }
        : { failure: commandFailureMessage(Cause.squash(exit.cause), command) }
    }
  },
  useCommandHandler,
  useKeyHint,
  useRunCommand: () => {
    const registry = useContext(RegistryContext)
    return useCallback((commandId: string) => runCommand(registry, commandId), [registry])
  },
  useSettings: () => useAtomValue(settingsWithPluginsAtom),
  useKeepWebPage,
} satisfies Partial<UiHost>
