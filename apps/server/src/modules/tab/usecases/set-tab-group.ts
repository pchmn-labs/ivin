import { groupOfKey, putInGroup } from "@ivin/contracts/tab-groups"
import { Effect } from "effect"
import { reorder } from "../rules/reorder.ts"
import { listTabs } from "./list-tabs.ts"
import { TabStore } from "./tab-store.ts"

export const setTabGroup = (
  projectPath: string,
  key: string,
  groupId: string | null,
  keys?: readonly string[],
) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    const bar = yield* store.barOf(projectPath)
    const order = keys === undefined ? undefined : reorder(bar.keys, keys)
    yield* store.setBar(projectPath, putInGroup(bar, key, groupId, order))
    const tab = yield* store.find(key)
    if (tab !== null && groupId === null && groupOfKey(bar.groups, key) !== undefined)
      yield* store.markUngrouped([key])
    return yield* listTabs(projectPath)
  })
