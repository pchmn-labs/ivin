import { withNewGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const createGroup = (projectPath: string, key: string, name: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    yield* store.setBar(projectPath, withNewGroup(bar, key, { id: crypto.randomUUID(), name }))
    return yield* listTabs(projectPath)
  })
