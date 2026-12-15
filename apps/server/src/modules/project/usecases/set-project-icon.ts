import {
  ProjectIconRejected,
  ProjectNotFound,
  type ProjectIcon,
  type ProjectIconChange,
} from "@ivin/contracts/project"
import { Clock, Effect } from "effect"
import { ProjectIconFiles } from "./project-icon-files.ts"
import { ProjectStore } from "./project-store.ts"

export const setProjectIcon = (path: string, change: ProjectIconChange) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const files = yield* ProjectIconFiles
    if (!(yield* store.isKnown(path))) return yield* new ProjectNotFound({ path })
    const current = yield* store.icon(path)
    // The image stays while the creature or the letter is shown, so the user can go back to it.
    const kept = {
      ...(current?.seed !== undefined && { seed: current.seed }),
      ...(current?.hue !== undefined && { hue: current.hue }),
      ...(current?.image !== undefined && { image: current.image }),
    }

    if (change.kind === "reset") {
      yield* files.remove(path)
      yield* store.saveIcon(path, null)
    } else if (change.kind === "creature") {
      yield* store.saveIcon(path, {
        ...kept,
        ...(change.seed !== undefined && { seed: change.seed }),
        ...(change.hue !== undefined && { hue: change.hue }),
      } satisfies ProjectIcon)
    } else if (change.kind === "letter") {
      yield* store.saveIcon(path, {
        ...kept,
        ...(change.hue !== undefined && { hue: change.hue }),
        shown: "letter",
      } satisfies ProjectIcon)
    } else if (change.file === undefined) {
      if (kept.image === undefined) return yield* new ProjectIconRejected({ reason: "unreadable" })
      // A failed replacement may have removed the file its record still points to.
      yield* files.dataUrl(path, kept.image.mediaType)
      yield* store.saveIcon(path, { ...kept, shown: "image" })
    } else {
      const mediaType = yield* files.store(path, change.file)
      const version = yield* Clock.currentTimeMillis
      yield* store.saveIcon(path, { ...kept, image: { version, mediaType }, shown: "image" })
    }
    return yield* store.listOpen
  })
