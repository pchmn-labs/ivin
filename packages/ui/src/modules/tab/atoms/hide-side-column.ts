import { TabRpcs } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { withSideColumnHidden } from "../rules/side-column.ts"
import { changeSideColumn, type SideColumnKey } from "./get-side-column.ts"

export const hideSideColumn = Effect.fnUntraced(function* ({
  hidden,
  ...key
}: SideColumnKey & { readonly hidden: boolean }) {
  const client = yield* rpcClient(TabRpcs)
  return yield* changeSideColumn(
    key,
    (column) => withSideColumnHidden(column, hidden),
    client["tab.hideSideColumn"]({ sessionId: key.sessionId, hidden }),
  )
})

export const hideSideColumnAtom =
  serverRuntime.fn<Parameters<typeof hideSideColumn>[0]>()(hideSideColumn)
