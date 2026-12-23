import { withoutGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const ungroup = (projectPath: string, groupId: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    const freed = new Set(bar.groups.find(({ id }) => id === groupId)?.keys)
    yield* store.setBar(projectPath, withoutGroup(bar, groupId))
    const tabs = yield* store.listByProject(projectPath)
    yield* store.markUngrouped(
      tabs.flatMap((tab) =>
        tab.kind === "session" && freed.has(tab.sessionId) ? [tab.sessionId] : [],
      ),
    )
    return yield* listTabs(projectPath)
  })
