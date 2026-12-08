import { TranscriptItemNotFound } from "@ivin/contracts/transcript"
import type { TextRange } from "@ivin/plugin-api/ui"
import { strongFamily } from "@ivin/state/strong-family"
import { Data, Effect, Option, Stream } from "effect"
import { Atom } from "effect/reactivity"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { rowHolding } from "../rules/turns.ts"
import { transcriptOf } from "./get-items.ts"

export type JumpLight = "message" | TextRange

export interface JumpTarget {
  readonly itemId: string
  readonly light?: JumpLight
}

// What lights once a jump has brought it on screen; a new object for each jump.
export const lightOf = strongFamily((_sessionId: string) =>
  Atom.keepAlive(Atom.make<JumpTarget | null>(null)),
)

// Kept alive: a jump can be asked before the session's transcript is on screen.
export const jumpTargetOf = strongFamily((_sessionId: string) =>
  Atom.keepAlive(Atom.make<JumpTarget | null>(null)),
)

class TranscriptNotLoaded extends Data.TaggedError("TranscriptNotLoaded") {}

// One per session, so a jump replaces only an earlier one in the same transcript.
export const jumpToItemOf = strongFamily((sessionId: string) =>
  serverRuntime.fn<{
    readonly itemId: string
    readonly position?: number
    readonly light?: JumpLight
  }>()(
    Effect.fnUntraced(function* ({ itemId, position, light }, get) {
      const client = yield* ServerClient
      const { list, paging, view } = transcriptOf(sessionId)
      get.mount(list.ids)
      const opened = yield* get.stream(view).pipe(
        Stream.filter((v) => v.loaded || v.failed),
        Stream.runHead,
      )
      if (Option.isSome(opened) && !opened.value.loaded) return yield* new TranscriptNotLoaded()
      const at =
        position ??
        (yield* list.get(itemId))?.position ??
        (yield* client["transcript.getItemPosition"]({ sessionId, itemId }))

      const oldestId = get.registry.get(list.ids)[0]
      const oldest = oldestId === undefined ? undefined : yield* list.get(oldestId)
      if (oldest !== undefined && at < oldest.position) {
        const page = yield* client["transcript.getItems"]({
          sessionId,
          position: at,
          before: 0,
          after: oldest.position - at,
        })
        yield* list.upsert(page.items, { keepExisting: true })
        yield* Atom.update(paging, (w) => ({ ...w, hasBefore: page.hasBefore }))
      }
      // A background task shows in the fold under the last turn, not in a row.
      if (rowHolding(get.registry.get(view).rows, itemId) === -1)
        return yield* new TranscriptItemNotFound({ sessionId, itemId })
      // A new object each time, so a second jump to the same item scrolls again.
      get.set(jumpTargetOf(sessionId), light === undefined ? { itemId } : { itemId, light })
    }),
  ),
)
