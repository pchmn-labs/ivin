import { withGroupChanged, type TabGroupChange } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const changeGroup = (projectPath: string, groupId: string, change: TabGroupChange) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    yield* store.setBar(projectPath, withGroupChanged(bar, groupId, change))
    return yield* listTabs(projectPath)
  })
