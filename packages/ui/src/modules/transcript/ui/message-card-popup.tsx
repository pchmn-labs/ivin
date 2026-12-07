import { PreviewCard } from "@base-ui/react/preview-card"
import type { UserMessageEntry } from "@ivin/contracts/transcript"
import { KeyHints } from "../../../core/components/key-hints/key-hints.tsx"
import { plainText } from "../rules/message-marks.ts"

export default function MessageCardPopup({
  open,
  anchor,
  message,
  below,
  byKeyboard,
}: {
  open: boolean
  anchor: Element
  message: UserMessageEntry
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
            <p className="iv-message-marks__bubble">{plainText(message.text)}</p>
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
