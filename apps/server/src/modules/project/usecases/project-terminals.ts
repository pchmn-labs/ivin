import { Context, type Effect } from "effect"

export class ProjectTerminals extends Context.Service<
  ProjectTerminals,
  {
    readonly closeAll: (projectPath: string) => Effect.Effect<void>
  }
>()("ivin/server/ProjectTerminals") {}
