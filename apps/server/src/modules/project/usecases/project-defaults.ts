import type { ProjectDefaults } from "@ivin/contracts/harness"
import { ProjectNotFound } from "@ivin/contracts/project"
import { Effect } from "effect"
import { ProjectStore } from "./project-store.ts"

export const getProjectDefaults = (path: string) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    if (!(yield* store.isKnown(path))) return yield* new ProjectNotFound({ path })
    return yield* store.defaults(path)
  })

export const setProjectDefaults = (path: string, defaults: ProjectDefaults) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    if (!(yield* store.isKnown(path))) return yield* new ProjectNotFound({ path })
    yield* store.saveDefaults(path, defaults)
    return defaults
  })
