import type { TranscriptRowDecision } from "@ivin/plugin-api/ui"
import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { sessionMessageOf } from "@ivin/contracts/session-message"
import { AsyncResult, Atom } from "effect/reactivity"
import { memo, useMemo } from "react"
import { Slot } from "../../../app/slot-renderer.tsx"
import { foldsOf, setFoldAtom } from "../atoms/folds.ts"
import { transcriptOf } from "../atoms/get-items.ts"
import { lightOf } from "../atoms/jump-target.ts"
import { sessionConversationOf } from "../atoms/session-conversation.ts"
import { exchangeFoldKey, type SessionExchange as Exchange } from "../rules/session-exchanges.ts"
import { shownSessionMessage } from "../rules/shown-session-message.ts"

// Only the pages not loaded can hold an earlier exchange that the loaded rows do not show.
const useContinues = (sessionId: string, exchange: Exchange) => {
  const { peerId, continues, itemIds } = exchange
  const firstId = itemIds[0]!
  const earlier = useMemo(
    () =>
      Atom.readable((get) => {
        if (continues) return true
        if (!get(transcriptOf(sessionId).paging).hasBefore) return false
        const position = get(transcriptOf(sessionId).list.item(firstId))?.position ?? 0
        const result = get(sessionConversationOf(sessionId, peerId).listed(firstId))
        return AsyncResult.isSuccess(result) && result.value.some((m) => m.position < position)
      }),
    [sessionId, peerId, continues, firstId],
  )
  return useAtomValue(earlier)
}

export const SessionExchange = memo(function SessionExchange({
  sessionId,
  exchange,
  decisions,
}: {
  sessionId: string
  exchange: Exchange
  decisions: ReadonlyMap<string, TranscriptRowDecision>
}) {
  const { itemIds } = exchange
  const messagesAtom = useMemo(
    () =>
      Atom.readable((get) =>
        itemIds.flatMap((id) => {
          if (decisions.get(id) === "hide") return []
          const item = get(transcriptOf(sessionId).list.item(id))
          return (item && sessionMessageOf(item)) ?? []
        }),
      ),
    [sessionId, itemIds, decisions],
  )
  const messages = useAtomValue(messagesAtom)
  const shown = useMemo(() => messages.map(shownSessionMessage), [messages])
  const continues = useContinues(sessionId, exchange)
  const openAtom = useMemo(
    () =>
      Atom.readable((get) => {
        const folds = get(foldsOf(sessionId))
        return itemIds.some((id) => folds.get(exchangeFoldKey(id)))
      }),
    [sessionId, itemIds],
  )
  const open = useAtomValue(openAtom)
  const setFold = useAtomSet(setFoldAtom)
  const light = useAtomValue(lightOf(sessionId))
  const setLight = useAtomSet(lightOf(sessionId))
  const litId = light !== null && itemIds.includes(light.itemId) ? light.itemId : null
  if (shown.length === 0) return null
  return (
    <div className="iv-transcript__column">
      <div
        className="iv-transcript__item"
        data-testid="session-exchange"
        onAnimationEnd={() => litId !== null && setLight(null)}
      >
        <Slot
          slot="transcript.sessionExchange"
          props={{
            sessionId,
            peer: {
              sessionId: exchange.peerId,
              title: messages.findLast(({ peerTitle }) => peerTitle !== null)?.peerTitle ?? null,
            },
            messages: shown,
            continues,
            litId,
            open,
            // The fold is kept by message, as an older page changes the first one.
            onOpenChange: (next) => {
              for (const id of next ? itemIds.slice(0, 1) : itemIds)
                setFold({ sessionId, key: exchangeFoldKey(id), open: next })
            },
          }}
        />
      </div>
    </div>
  )
})
