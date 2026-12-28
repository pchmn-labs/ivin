import type { SideColumn } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { TabStore } from "./tab-store.ts"
import { closeSubViewsOfOtherFolders } from "./tab-sub-views.ts"

export const sideColumnOf = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* TabStore
    return {
      sessionId,
      views: yield* store.sideViewsOf(sessionId),
      hidden: yield* store.isSideColumnHidden(sessionId),
    } satisfies SideColumn
  })

export const getSideColumn = (sessionId: string) =>
  Effect.andThen(closeSubViewsOfOtherFolders(sessionId), sideColumnOf(sessionId))
