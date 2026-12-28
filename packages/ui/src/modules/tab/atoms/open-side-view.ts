import { TabRpcs, type SubView } from "@ivin/contracts/tab"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { rpcClient } from "../../../core/server-client.ts"
import { withSideViewOpen } from "../rules/side-column.ts"
import { changeSideColumn, type SideColumnKey } from "./get-side-column.ts"

// The last session a side view was opened for, a new object each time: its column says so when it has no room to show.
export const sideViewOpenedAtom = Atom.make<{ readonly sessionId: string } | null>(null).pipe(
  Atom.keepAlive,
)

export const openSideView = Effect.fnUntraced(function* ({
  view,
  ...key
}: SideColumnKey & { readonly view: SubView }) {
  yield* Atom.set(sideViewOpenedAtom, { sessionId: key.sessionId })
  const client = yield* rpcClient(TabRpcs)
  return yield* changeSideColumn(
    key,
    (column) => withSideViewOpen(column, view),
    client["tab.openSideView"]({ sessionId: key.sessionId, view }),
  )
})
