import { Context, type Effect, type Stream } from "effect"

export interface PluginProjectsService {
  // The folders of the trusted projects.
  readonly trusted: Effect.Effect<ReadonlyArray<string>>
  // The open projects' own paths, by the trusted folder each one resolves to.
  readonly openAs: Effect.Effect<ReadonlyMap<string, ReadonlyArray<string>>>
  // The open projects, by path, holding each folder or workspace file that `trusted` lists.
  readonly holders: Effect.Effect<ReadonlyMap<string, ReadonlyArray<string>>>
  // Every project ivin knows, by path.
  readonly known: Effect.Effect<ReadonlyArray<string>>
  // Emits after a project opens, closes or is trusted.
  readonly changes: Stream.Stream<void>
}

// Null when the server has no projects: no project plugin loads.
export const PluginProjects = Context.Reference<PluginProjectsService | null>(
  "ivin/server/PluginProjects",
  { defaultValue: () => null },
)
