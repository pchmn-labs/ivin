import { Effect } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { transcriptOf } from "./get-items.ts"

// Loads every item from `position` up to the oldest one loaded, so the list stays one run of items.
export const loadItemsFromAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly position: number
}>()(
  Effect.fnUntraced(function* ({ sessionId, position }, get) {
    const client = yield* ServerClient
    const { list, paging } = transcriptOf(sessionId)
    const firstId = get.registry.get(list.ids)[0]
    const first = firstId === undefined ? undefined : yield* list.get(firstId)
    if (first === undefined || first.position <= position) return

    const page = yield* client["transcript.getItems"]({
      sessionId,
      position,
      before: 0,
      after: first.position - position,
    })
    yield* list.upsert(page.items, { keepExisting: true })
    yield* Atom.update(paging, (w) => ({ ...w, hasBefore: page.hasBefore }))
  }),
)
