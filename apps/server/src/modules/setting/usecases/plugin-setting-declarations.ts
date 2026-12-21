import type { PluginSettingDeclaration } from "@ivin/contracts/setting"
import { Context, Effect, Stream } from "effect"

export interface PluginSettingDeclarationsService {
  // Read fresh on each call.
  readonly current: Effect.Effect<ReadonlyArray<PluginSettingDeclaration>>
  // Emits each time a plugin is added, removed or edited, so `current` may have changed.
  readonly changed: Stream.Stream<unknown>
}

export const PluginSettingDeclarations = Context.Reference<PluginSettingDeclarationsService>(
  "ivin/server/PluginSettingDeclarations",
  { defaultValue: () => ({ current: Effect.succeed([]), changed: Stream.empty }) },
)
