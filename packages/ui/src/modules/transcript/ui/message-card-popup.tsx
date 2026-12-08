import { PreviewCard } from "@base-ui/react/preview-card"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { useAtomValue } from "@effect/atom-react"
import type { MessageMark } from "@ivin/plugin-api/ui"
import { Slot } from "../../../app/slot-renderer.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { KeyHints } from "../../../core/components/key-hints/key-hints.tsx"
import { messageMarksAtom } from "../../plugin/atoms/contributions.ts"
import { plainText } from "../rules/message-marks.ts"

export default function MessageCardPopup({
  open,
  anchor,
  sessionId,
  message,
  end,
  below,
  byKeyboard,
}: {
  open: boolean
  anchor: Element
  sessionId: string
  message: UserMessageEntry
  // The position of the next turn's message; null for the last turn.
  end: number | null
  below: boolean
  byKeyboard: boolean
}) {
  return (
    <PreviewCard.Root open={open}>
      <PreviewCard.Portal>
        <PreviewCard.Positioner
          className="iv-message-marks__positioner"
          data-keyboard={byKeyboard || undefined}
          anchor={anchor}
          side="left"
          // Clear of the marks' 6px pill by 8px.
          sideOffset={14}
          // Toward the column's middle, so the card never leaves the transcript.
          align={below ? "start" : "end"}
          alignOffset={-20}
          collisionPadding={8}
        >
          <PreviewCard.Popup
            className="iv-message-marks__card"
            data-testid="message-card"
            aria-hidden="true"
          >
            <div className="iv-message-marks__ask">
              <BubbleMark sessionId={sessionId} itemId={message.id} />
              <p className="iv-message-marks__bubble">{plainText(message.text)}</p>
            </div>
            <div className="iv-message-marks__slot">
              <Slot
                slot="transcript.markCard"
                props={{
                  sessionId,
                  turn: { id: message.id, position: message.position, end },
                }}
              />
            </div>
            {message.lastAgentMessage === null ? (
              <p className="iv-message-marks__none">No answer yet</p>
            ) : (
              <p className="iv-message-marks__answer">{plainText(message.lastAgentMessage)}</p>
            )}
            {byKeyboard && (
              <KeyHints
                hints={[
                  { key: "↵", label: "Jump" },
                  { key: "Esc", label: "Close" },
                ]}
              />
            )}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  )
}

// Each contribution is a hook: a new key when plugins come or go keeps the hook order fixed per mount.
function BubbleMark({ sessionId, itemId }: { sessionId: string; itemId: string }) {
  const contributions = useAtomValue(messageMarksAtom)
  return (
    <BubbleMarkOf
      key={contributions.map((contribution) => contribution.pluginId).join(" ")}
      sessionId={sessionId}
      itemId={itemId}
      uses={contributions.map((contribution) => contribution.marks.useMark)}
    />
  )
}

function BubbleMarkOf({
  sessionId,
  itemId,
  uses,
}: {
  sessionId: string
  itemId: string
  uses: ReadonlyArray<(sessionId: string, itemId: string) => MessageMark | null>
}) {
  const mark = uses.map((use) => use(sessionId, itemId)).find((found) => found !== null)
  if (mark == null) return null
  return (
    <span className="iv-message-marks__bubble-mark">
      <Icon name={mark.icon} size={12} />
    </span>
  )
}
