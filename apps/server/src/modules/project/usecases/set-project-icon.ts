import { ProjectNotFound, type ProjectIcon, type ProjectIconChange } from "@ivin/contracts/project"
import { Clock, Effect } from "effect"
import { ProjectIconFiles } from "./project-icon-files.ts"
import { ProjectStore } from "./project-store.ts"

export const setProjectIcon = (path: string, change: ProjectIconChange) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const files = yield* ProjectIconFiles
    if (!(yield* store.isKnown(path))) return yield* new ProjectNotFound({ path })
    const current = yield* store.icon(path)
    const kept = {
      ...(current?.seed !== undefined && { seed: current.seed }),
      ...(current?.hue !== undefined && { hue: current.hue }),
    }

    if (change.kind === "reset") {
      yield* files.remove(path)
      yield* store.saveIcon(path, null)
    } else if (change.kind === "creature") {
      yield* files.remove(path)
      yield* store.saveIcon(path, {
        ...kept,
        ...(change.seed !== undefined && { seed: change.seed }),
        ...(change.hue !== undefined && { hue: change.hue }),
      } satisfies ProjectIcon)
    } else {
      const mediaType = yield* files.store(path, change.file)
      const version = yield* Clock.currentTimeMillis
      yield* store.saveIcon(path, { ...kept, image: { version, mediaType } })
    }
    return yield* store.listOpen
  })

export const getProjectIconImage = (path: string) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const icon = yield* store.icon(path)
    if (icon?.image === undefined) return yield* new ProjectNotFound({ path })
    return yield* (yield* ProjectIconFiles).dataUrl(path, icon.image.mediaType)
  })
