import { useAtomValue } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { Slot } from "../../../app/slot-renderer.tsx"
import { transcriptOf } from "../atoms/get-items.ts"
import { memo, useState } from "react"
import { MessageActions } from "./message-actions.tsx"
import { MessageDecorations } from "./message-decorations.tsx"
import { FoldedRow } from "./folded-row.tsx"
import "./transcript-view.css"

// `answer`: the row is the final answer of an ended turn.
export const TranscriptRow = memo(function TranscriptRow({
  sessionId,
  id,
  answer,
  folded = false,
}: {
  sessionId: string
  id: string
  answer?: boolean
  folded?: boolean
}) {
  const item = useAtomValue(transcriptOf(sessionId).list.item(id))
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  if (!item || item.type === "usage") return null
  // A user message or an ended turn's answer: the messages with a row of actions.
  const acted = !folded && item.type === "message" && (item.role === "user" || answer === true)

  return (
    <div className="iv-transcript__column" data-row-id={id}>
      <div
        ref={setElement}
        className="iv-transcript__item"
        data-testid="transcript-item"
        data-type={item.type}
        data-item-id={id}
        data-message-text={acted || undefined}
        {...(acted &&
          item.type === "message" && { "data-role": item.role, "data-position": item.position })}
      >
        {folded ? (
          <FoldedRow sessionId={sessionId} item={item}>
            <ItemSlot item={item} sessionId={sessionId} />
          </FoldedRow>
        ) : (
          <ItemSlot item={item} sessionId={sessionId} />
        )}
        {acted && item.type === "message" && (
          <>
            <MessageActions sessionId={sessionId} item={item} />
            <MessageDecorations sessionId={sessionId} itemId={id} role={item.role} item={element} />
          </>
        )}
      </div>
    </div>
  )
})

export function ItemSlot({ item, sessionId }: { item: TranscriptItem; sessionId: string }) {
  if (item.type === "tool_call") {
    return <Slot slot="transcript.toolCall" tool={item.name} props={{ item, sessionId }} />
  }
  if (item.type === "approval")
    return <Slot slot="transcript.approval" props={{ item, sessionId }} />
  if (item.type === "question")
    return <Slot slot="transcript.question" props={{ item, sessionId }} />
  if (item.type === "usage" || item.type === "task") return null
  return <Slot slot="transcript.message" props={{ item, sessionId }} />
}
