import { ProjectNotOpen } from "@ivin/contracts/project"
import { Effect } from "effect"
import { selectionAfterRemoval } from "../../../shared/rules/selection-after-removal.ts"
import { ProjectStore } from "./project-store.ts"
import { ProjectTerminals } from "./project-terminals.ts"
import { ProjectTabs } from "./project-tabs.ts"
import { ProjectFileLists } from "./project-file-lists.ts"

export const closeProject = (path: string) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const open = yield* store.listOpen
    const order = open.projects.map((project) => project.path)
    if (!order.includes(path)) return yield* new ProjectNotOpen({ path })
    yield* (yield* ProjectTerminals).closeAll(path)
    yield* (yield* ProjectTabs).closeAll(path)
    yield* (yield* ProjectFileLists).forget(path)
    yield* store.removeOpen(path)
    if (open.selectedPath === path) yield* store.select(selectionAfterRemoval(order, path))
    return yield* store.listOpen
  })
