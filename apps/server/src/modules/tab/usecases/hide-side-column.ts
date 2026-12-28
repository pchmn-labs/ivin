import { Effect } from "effect"
import { sideColumnOf } from "./get-side-column.ts"
import { TabStore } from "./tab-store.ts"
import { closeSubViewsOfOtherFolders } from "./tab-sub-views.ts"

export const hideSideColumn = (sessionId: string, hidden: boolean) =>
  Effect.gen(function* () {
    yield* closeSubViewsOfOtherFolders(sessionId)
    yield* (yield* TabStore).setSideColumnHidden(sessionId, hidden)
    return yield* sideColumnOf(sessionId)
  })
