import type { AtomRegistry } from "effect/reactivity"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { CommandFailure } from "../rules/command-failure.ts"
import { reportPluginFailureAtom } from "../../plugin/atoms/report-plugin-failure.ts"
import type { CommandChoices } from "@ivin/plugin-api/ui"
import { isPluginOnInSelectedProjectAtom } from "../../plugin/atoms/plugins-only-in.ts"
import { handles } from "../rules/command.ts"
import { commandHandlersAtom, commandsAtom } from "./commands.ts"

export const notifyCommandFailure = ({ message, retry }: CommandFailure): void =>
  notify({ message, ...(retry && { action: { label: "Retry", onClick: retry } }) })

// The last handler registered wins: a component mounted later takes over the command.
// A plugin off in the selected project neither offers its commands nor handles any.
export const handlerOf = (registry: AtomRegistry.AtomRegistry, commandId: string) => {
  const isOn = registry.get(isPluginOnInSelectedProjectAtom)
  const owner = registry.get(commandsAtom).find((command) => command.id === commandId)?.pluginId
  if (owner != null && !isOn(owner)) return undefined
  return registry
    .get(commandHandlersAtom)
    .findLast(
      (candidate) =>
        handles(commandId)(candidate) && (candidate.pluginId === null || isOn(candidate.pluginId)),
    )
}

// False when no handler runs the command, so the key can keep its default action.
export const runCommand = (registry: AtomRegistry.AtomRegistry, commandId: string): boolean => {
  const handler = handlerOf(registry, commandId)
  if (handler === undefined) return false
  settle(registry, commandId, handler.pluginId, handler.run)
  return true
}

// A choice picked in the command palette fails as its command would.
export const runCommandChoice = (
  registry: AtomRegistry.AtomRegistry,
  commandId: string,
  pluginId: string | null,
  pick: () => unknown,
): void => {
  // The plugin may have been turned off in the project while the palette was open.
  if (pluginId !== null && !registry.get(isPluginOnInSelectedProjectAtom)(pluginId)) return
  settle(registry, commandId, pluginId, pick)
}

const settle = (
  registry: AtomRegistry.AtomRegistry,
  commandId: string,
  pluginId: string | null,
  work: () => unknown,
) => {
  // async turns a handler that throws synchronously into a rejection.
  const run = async (): Promise<unknown> => work()
  void run().catch((error: unknown) => {
    if (error instanceof CommandFailure) return notifyCommandFailure(error)
    const title = registry.get(commandsAtom).find((c) => c.id === commandId)?.title ?? commandId
    notify({ message: `${title} failed.` })
    if (pluginId !== null) {
      const reason = `Its command ${commandId} threw: ${error instanceof Error ? error.message : String(error)}`
      return registry.set(reportPluginFailureAtom, { id: pluginId, reason })
    }
    // Left unhandled, so the window's error reporter writes it to the log.
    throw error
  })
}

export const addCommandHandler = (
  registry: AtomRegistry.AtomRegistry,
  commandId: string,
  run: () => unknown,
  pluginId: string | null,
  choices?: () => CommandChoices | null,
  when?: () => boolean,
): (() => void) => {
  const handler = {
    commandId,
    run,
    pluginId,
    ...(choices !== undefined && { choices }),
    ...(when !== undefined && { when }),
  }
  registry.set(commandHandlersAtom, [...registry.get(commandHandlersAtom), handler])
  return () =>
    registry.set(
      commandHandlersAtom,
      registry.get(commandHandlersAtom).filter((h) => h !== handler),
    )
}
