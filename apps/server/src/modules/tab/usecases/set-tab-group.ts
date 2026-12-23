import { groupOfKey, putInGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { reorder } from "../rules/reorder.ts"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const setTabGroup = (
  projectPath: string,
  keys: readonly string[],
  groupId: string | null,
  order?: readonly string[],
) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    const wholeOrder = order === undefined ? undefined : reorder(bar.keys, order)
    yield* store.setBar(projectPath, putInGroup(bar, keys, groupId, wholeOrder))
    if (groupId === null) {
      const takenOut = keys.filter((key) => groupOfKey(bar.groups, key) !== undefined)
      const tabs = yield* Effect.forEach(takenOut, store.find)
      yield* store.markUngrouped(tabs.flatMap((tab) => (tab === null ? [] : [tab.sessionId])))
    }
    return yield* listTabs(projectPath)
  })
