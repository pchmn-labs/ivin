import { callNotFound, type CallFailed, type PluginMethod } from "@ivin/contracts/plugin"
import { Context, Effect, type Schema } from "effect"

export interface PluginMiniAppCommandsService {
  readonly tools: (sessionId?: string) => Effect.Effect<ReadonlyArray<PluginMethod>>
  readonly runCommand: (
    command: string,
    args: Schema.Json,
  ) => Effect.Effect<Schema.Json, CallFailed>
  readonly callTool: (
    command: string,
    args: Schema.Json,
    sessionId: string,
  ) => Effect.Effect<Schema.Json, CallFailed>
}

// No mini-app commands exist when mini-apps are not mounted.
export const PluginMiniAppCommands = Context.Reference<PluginMiniAppCommandsService>(
  "ivin/server/PluginMiniAppCommands",
  {
    defaultValue: () => ({
      tools: () => Effect.succeed([]),
      runCommand: (command) => Effect.fail(callNotFound(command)),
      callTool: (command) => Effect.fail(callNotFound(command)),
    }),
  },
)
