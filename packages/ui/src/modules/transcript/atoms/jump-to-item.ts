import { TranscriptItemNotFound } from "@ivin/contracts/transcript"
import { strongFamily } from "@ivin/state/strong-family"
import { Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { rowHolding } from "../rules/turns.ts"
import { transcriptOf } from "./get-items.ts"

// A new object for each jump, so a second jump to the same item scrolls again.
export interface JumpTarget {
  readonly itemId: string
}

// Kept alive: a jump can be asked before the session's transcript is on screen.
export const jumpTargetOf = strongFamily((_sessionId: string) =>
  Atom.keepAlive(Atom.make<JumpTarget | null>(null)),
)

// `position`, when the caller knows it, saves asking the server for it.
export const jumpToItemAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly itemId: string
  readonly position?: number
}>()(
  Effect.fnUntraced(function* ({ sessionId, itemId, position }, get) {
    const client = yield* ServerClient
    const { list, paging, view } = transcriptOf(sessionId)
    get.mount(list.ids)
    yield* get.stream(paging).pipe(
      Stream.filter((p) => p.loaded),
      Stream.runHead,
    )
    const at =
      position ??
      (yield* list.get(itemId))?.position ??
      (yield* client["transcript.getItemPosition"]({ sessionId, itemId }))

    const firstId = get.registry.get(list.ids)[0]
    const first = firstId === undefined ? undefined : yield* list.get(firstId)
    if (first !== undefined && at < first.position) {
      const page = yield* client["transcript.getItems"]({
        sessionId,
        position: at,
        before: 0,
        after: first.position - at,
      })
      yield* list.upsert(page.items, { keepExisting: true })
      yield* Atom.update(paging, (w) => ({ ...w, hasBefore: page.hasBefore }))
    }
    // A background task shows in the fold under the last turn, not in a row.
    if (rowHolding(get.registry.get(view).rows, itemId) === -1)
      return yield* new TranscriptItemNotFound({ sessionId, itemId })
    get.set(jumpTargetOf(sessionId), { itemId })
  }),
)
