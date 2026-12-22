import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import type { TabSubViews } from "@ivin/contracts/tab"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { noSubViews, withSubViewsReordered } from "../rules/sub-views.ts"
import { subViewsOf } from "./list-sub-views.ts"

export const reorderSubViewsAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly workingFolder: string
  readonly keys: ReadonlyArray<string>
}>()(
  Effect.fnUntraced(function* ({ sessionId, workingFolder, keys }) {
    const client = yield* rpcClient(TabRpcs)
    const state = subViewsOf(sessionId, workingFolder)
    const before = (yield* state.get) ?? noSubViews(sessionId)
    return yield* optimistic<TabSubViews>({
      apply: state.set(withSubViewsReordered(before, keys)),
      rollback: state.set(before),
      reconcile: (answer) => state.set(answer),
    })(client["tab.reorderSubViews"]({ sessionId, keys }))
  }),
)
