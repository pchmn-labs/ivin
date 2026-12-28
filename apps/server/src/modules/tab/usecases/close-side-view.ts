import { sameSubView, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { getSideColumn, sideColumnOf } from "./get-side-column.ts"
import { TabStore } from "./tab-store.ts"

export const closeSideView = (sessionId: string, view: SubView) =>
  Effect.gen(function* () {
    const { views } = yield* getSideColumn(sessionId)
    if (views.some((entry) => sameSubView(entry.view, view)))
      yield* (yield* TabStore).removeSubView(sessionId, view)
    return yield* sideColumnOf(sessionId)
  })
