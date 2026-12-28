import { TabRpcs, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { rpcClient } from "../../../core/server-client.ts"
import { withSideViewOpen } from "../rules/side-column.ts"
import { changeSideColumn, type SideColumnKey } from "./get-side-column.ts"

export const openSideView = Effect.fnUntraced(function* ({
  view,
  ...key
}: SideColumnKey & { readonly view: SubView }) {
  const client = yield* rpcClient(TabRpcs)
  return yield* changeSideColumn(
    key,
    (column) => withSideViewOpen(column, view),
    client["tab.openSideView"]({ sessionId: key.sessionId, view }),
  )
})
