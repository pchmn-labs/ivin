import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import type { ProjectTabs } from "@ivin/contracts/tab"
import { gatherGroups } from "@ivin/contracts/tab-groups"
import { optimistic } from "@ivin/state/optimistic"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { groupedKeysOf, withGroupedKeys } from "../rules/grouped-bar.ts"
import { reorder } from "../rules/reorder.ts"
import { tabsOf } from "./list-tabs.ts"

export const reorderTabsAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly keys: ReadonlyArray<string>
}>()(
  Effect.fnUntraced(function* ({ projectPath, keys }) {
    const client = yield* rpcClient(TabRpcs)
    const state = tabsOf(projectPath)
    const before = yield* state.get
    if (before === null) return undefined
    const bar = groupedKeysOf(before)
    return yield* optimistic<ProjectTabs>({
      apply: state.set(
        withGroupedKeys(before, gatherGroups({ ...bar, keys: reorder(bar.keys, keys) })),
      ),
      rollback: state.set(before),
      reconcile: (answer) => state.set(answer),
    })(client["tab.reorder"]({ projectPath, keys }))
  }),
)
