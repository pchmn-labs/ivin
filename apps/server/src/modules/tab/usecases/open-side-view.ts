import { sameSubView, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { closeSubView } from "./close-sub-view.ts"
import { sideColumnOf } from "./get-side-column.ts"
import { TabStore } from "./tab-store.ts"
import { closeSubViewsOfOtherFolders } from "./tab-sub-views.ts"

export const openSideView = (sessionId: string, view: SubView) =>
  Effect.gen(function* () {
    const session = yield* closeSubViewsOfOtherFolders(sessionId)
    const store = yield* TabStore
    const open = (yield* store.sideViewsOf(sessionId)).some((entry) =>
      sameSubView(entry.view, view),
    )
    if (open) yield* store.foldSideView(sessionId, view, false)
    else {
      yield* closeSubView(sessionId, view)
      yield* store.appendSideView(sessionId, view, session.workingFolder)
    }
    yield* store.setSideColumnHidden(sessionId, false)
    return yield* sideColumnOf(sessionId)
  })
