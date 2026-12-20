import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import type { SubView, TabSubViews } from "@ivin/contracts/tab"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { noSubViews, withSubViewOpen } from "../rules/sub-views.ts"
import { subViewsOf } from "./list-sub-views.ts"

export const openSubView = Effect.fnUntraced(function* (
  sessionId: string,
  workingFolder: string,
  subView: SubView,
) {
  const client = yield* rpcClient(TabRpcs)
  const state = subViewsOf(sessionId, workingFolder)
  const before = (yield* state.get) ?? noSubViews(sessionId)
  return yield* optimistic<TabSubViews>({
    apply: state.set(withSubViewOpen(before, subView)),
    rollback: state.set(before),
    reconcile: (answer) => state.set(answer),
  })(client["tab.openSubView"]({ sessionId, subView }))
})

export const openSubViewAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly workingFolder: string
  readonly subView: SubView
}>()(({ sessionId, workingFolder, subView }) => openSubView(sessionId, workingFolder, subView))
