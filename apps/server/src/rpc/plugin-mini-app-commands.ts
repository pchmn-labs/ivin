import { CommandNotFound, type CommandFailed, type PluginCommand } from "@ivin/contracts/plugin"
import { Context, Effect, type Schema } from "effect"

export interface PluginMiniAppCommandsService {
  readonly tools: (sessionId?: string) => Effect.Effect<ReadonlyArray<PluginCommand>>
  readonly runCommand: (
    command: string,
    args: Schema.Json,
  ) => Effect.Effect<Schema.Json, CommandNotFound | CommandFailed>
  readonly callTool: (
    command: string,
    args: Schema.Json,
    sessionId: string | null,
  ) => Effect.Effect<Schema.Json, CommandNotFound | CommandFailed>
}

// No mini-app commands exist when mini-apps are not mounted.
export const PluginMiniAppCommands = Context.Reference<PluginMiniAppCommandsService>(
  "ivin/server/PluginMiniAppCommands",
  {
    defaultValue: () => ({
      tools: () => Effect.succeed([]),
      runCommand: (command) => Effect.fail(new CommandNotFound({ command })),
      callTool: (command) => Effect.fail(new CommandNotFound({ command })),
    }),
  },
)
