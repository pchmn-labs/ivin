import { subViewKey } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { reorder } from "../rules/reorder.ts"
import { TabStore } from "./tab-store.ts"
import { closeSubViewsOfOtherFolders, tabSubViews } from "./tab-sub-views.ts"

export const reorderSubViews = (sessionId: string, keys: readonly string[]) =>
  Effect.gen(function* () {
    yield* closeSubViewsOfOtherFolders(sessionId)
    const store = yield* TabStore
    const current = (yield* store.subViewsOf(sessionId)).map((entry) => subViewKey(entry.subView))
    yield* store.setSubViewOrder(sessionId, reorder(current, keys))
    return yield* tabSubViews(sessionId)
  })
