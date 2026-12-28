import { TabRpcs, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { withSideViewClosed } from "../rules/side-column.ts"
import { changeSideColumn, type SideColumnKey } from "./get-side-column.ts"

export const closeSideView = Effect.fnUntraced(function* ({
  view,
  ...key
}: SideColumnKey & { readonly view: SubView }) {
  const client = yield* rpcClient(TabRpcs)
  return yield* changeSideColumn(
    key,
    (column) => withSideViewClosed(column, view),
    client["tab.closeSideView"]({ sessionId: key.sessionId, view }),
  )
})

export const closeSideViewAtom =
  serverRuntime.fn<Parameters<typeof closeSideView>[0]>()(closeSideView)
