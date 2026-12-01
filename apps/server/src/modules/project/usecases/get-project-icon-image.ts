import { ProjectNotFound } from "@ivin/contracts/project"
import { Effect } from "effect"
import { ProjectIconFiles } from "./project-icon-files.ts"
import { ProjectStore } from "./project-store.ts"

export const getProjectIconImage = (path: string) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const icon = yield* store.icon(path)
    if (icon?.image === undefined) return yield* new ProjectNotFound({ path })
    return yield* (yield* ProjectIconFiles).dataUrl(path, icon.image.mediaType)
  })
