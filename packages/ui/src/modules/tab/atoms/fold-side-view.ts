import { TabRpcs, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { withSideViewFolded } from "../rules/side-column.ts"
import { changeSideColumn, type SideColumnKey } from "./get-side-column.ts"

export const foldSideView = Effect.fnUntraced(function* ({
  view,
  folded,
  ...key
}: SideColumnKey & { readonly view: SubView; readonly folded: boolean }) {
  const client = yield* rpcClient(TabRpcs)
  return yield* changeSideColumn(
    key,
    (column) => withSideViewFolded(column, view, folded),
    client["tab.foldSideView"]({ sessionId: key.sessionId, view, folded }),
  )
})

export const foldSideViewAtom = serverRuntime.fn<Parameters<typeof foldSideView>[0]>()(foldSideView)
