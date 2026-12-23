import { withNewGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const createGroup = (projectPath: string, keys: readonly string[], name: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    yield* store.setBar(projectPath, withNewGroup(bar, keys, { id: crypto.randomUUID(), name }))
    return yield* listTabs(projectPath)
  })
