import { gatherGroups } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { reorder } from "../rules/reorder.ts"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const reorderTabs = (projectPath: string, keys: readonly string[]) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    yield* store.setBar(projectPath, gatherGroups({ ...bar, keys: reorder(bar.keys, keys) }))
    return yield* listTabs(projectPath)
  })
