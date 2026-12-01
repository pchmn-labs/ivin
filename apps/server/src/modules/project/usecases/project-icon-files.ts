import type { ProjectIconMediaType, ProjectIconRejected } from "@ivin/contracts/project"
import { Context, type Effect } from "effect"

export class ProjectIconFolder extends Context.Service<
  ProjectIconFolder,
  { readonly path: string }
>()("ivin/server/ProjectIconFolder") {}

export class ProjectIconFiles extends Context.Service<
  ProjectIconFiles,
  {
    // Copies the image at `source` into ivin's data folder as the project's image, replacing any
    // other; fails when its type or size is not accepted or it cannot be read.
    readonly store: (
      projectPath: string,
      source: string,
    ) => Effect.Effect<ProjectIconMediaType, ProjectIconRejected>
    readonly dataUrl: (
      projectPath: string,
      mediaType: ProjectIconMediaType,
    ) => Effect.Effect<string, ProjectIconRejected>
    readonly remove: (projectPath: string) => Effect.Effect<void>
  }
>()("ivin/server/ProjectIconFiles") {}
