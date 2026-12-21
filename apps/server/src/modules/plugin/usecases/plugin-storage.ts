import type { Schema } from "effect"
import { Context, type Effect } from "effect"
import type { PluginCallFailed } from "./plugin-services.ts"

export class PluginStorage extends Context.Service<
  PluginStorage,
  {
    // Undefined when the plugin stored nothing under the key.
    readonly get: (plugin: string, key: string) => Effect.Effect<Schema.Json | undefined>
    // Fails when the value, or the plugin's total with it, is over the limit.
    readonly set: (
      plugin: string,
      key: string,
      value: Schema.Json,
    ) => Effect.Effect<void, PluginCallFailed>
  }
>()("ivin/server/PluginStorage") {}
