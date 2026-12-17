import { Context, type Effect } from "effect"

export class ProjectFileLists extends Context.Service<
  ProjectFileLists,
  {
    // Drops the file lists kept for the project's sessions.
    readonly forget: (projectPath: string) => Effect.Effect<void>
  }
>()("ivin/server/ProjectFileLists") {}
