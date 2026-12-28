import type { SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { sideColumnOf } from "./get-side-column.ts"
import { TabStore } from "./tab-store.ts"
import { closeSubViewsOfOtherFolders } from "./tab-sub-views.ts"

export const foldSideView = (sessionId: string, view: SubView, folded: boolean) =>
  Effect.gen(function* () {
    yield* closeSubViewsOfOtherFolders(sessionId)
    yield* (yield* TabStore).foldSideView(sessionId, view, folded)
    return yield* sideColumnOf(sessionId)
  })
