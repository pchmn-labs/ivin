import type { ExternalPluginSource } from "@ivin/contracts/plugin"
import type { Effect, Stream } from "effect"
import { Context, Data } from "effect"
import type { PluginFolder } from "./user-plugins.ts"

// git's own message, or why the fetched folder cannot be a plugin.
export class PluginNotFetched extends Data.TaggedError("PluginNotFetched")<{
  readonly reason: string
  readonly problem: "notFetched" | "noFolder"
}> {}

export interface FetchRequest {
  readonly url: string
  // A folder of the repository; null for its root.
  readonly path: string | null
  // A branch, tag or full commit id; null for the default branch.
  readonly ref: string | null
}

// A plugin's files, fetched aside until `place` moves them in or `discard` drops them.
export interface FetchedPlugin {
  readonly folder: string
  // The text of its package.json, null when it has none.
  readonly manifest: string | null
  readonly commit: string
}

export interface ExternalPluginsService {
  // `~/.ivin/external-plugins`.
  readonly root: string
  readonly folders: Effect.Effect<ReadonlyArray<PluginFolder>>
  // The names of the folders whose files changed, once per burst of changes.
  readonly changes: Stream.Stream<string>
  readonly source: (folderName: string) => Effect.Effect<ExternalPluginSource | null>
  // Runs git without prompts, with the user's own config and credentials.
  readonly fetch: (request: FetchRequest) => Effect.Effect<FetchedPlugin, PluginNotFetched>
  // Replaces the folder named `folderName`, and its recorded source, with the fetched files.
  readonly place: (
    folderName: string,
    fetched: FetchedPlugin,
    source: ExternalPluginSource,
  ) => Effect.Effect<void>
  readonly discard: (fetched: FetchedPlugin) => Effect.Effect<void>
  readonly remove: (folderName: string) => Effect.Effect<void>
}

// Null when the server runs without a home folder: no external plugin loads or installs.
export const ExternalPlugins = Context.Reference<ExternalPluginsService | null>(
  "ivin/server/ExternalPlugins",
  { defaultValue: () => null },
)
