import { Popover } from "@base-ui/react/popover"
import { useRef, useState, type KeyboardEvent, type RefObject } from "react"
import type { TranscriptActionContribution } from "../../plugin/atoms/contributions.ts"
import { Button } from "../../../core/components/button/button.tsx"
import "./selection-bar.css"

export interface SelectionBarProps {
  readonly range: Range
  readonly actions: ReadonlyArray<TranscriptActionContribution>
  readonly container: RefObject<HTMLElement | null>
  readonly bar: RefObject<HTMLDivElement | null>
  readonly onRun: (action: TranscriptActionContribution) => void
  readonly onClose: () => void
}

export default function SelectionBarPopup({
  range,
  actions,
  container,
  bar,
  onRun,
  onClose,
}: SelectionBarProps) {
  const [focused, setFocused] = useState(0)
  // A row that redraws under the selection empties the range for a moment; the bar stays where it was.
  const lastRect = useRef<DOMRect | null>(null)
  const anchor = {
    getBoundingClientRect: () => {
      const rect = range.getBoundingClientRect()
      if (rect.width > 0 || rect.height > 0) lastRect.current = rect
      return lastRect.current ?? rect
    },
  }
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? actions.length - 1
          : (focused + step + actions.length) % actions.length
    if (step === 0 && event.key !== "Home" && event.key !== "End") return
    event.preventDefault()
    setFocused(to)
    bar.current?.querySelectorAll("button")[to]?.focus()
  }
  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal container={container}>
        <Popover.Positioner
          anchor={anchor}
          side="top"
          sideOffset={8}
          collisionPadding={8}
          collisionBoundary={container.current ?? "clipping-ancestors"}
          className="iv-selection-bar__positioner"
        >
          <Popover.Popup initialFocus={false} finalFocus={false} className="iv-selection-bar">
            <div
              ref={bar}
              role="toolbar"
              aria-label="Actions on the selected text"
              className="iv-selection-bar__actions"
              // Keeps the selection: a press on the bar would otherwise clear it.
              onMouseDown={(event) => event.preventDefault()}
              onKeyDown={move}
            >
              {actions.map((contribution, index) => (
                <Button
                  key={`${contribution.pluginId}/${index}`}
                  variant="ghost"
                  size="sm"
                  icon={contribution.action.icon}
                  tabIndex={index === focused ? 0 : -1}
                  onClick={() => onRun(contribution)}
                >
                  {contribution.action.title}
                </Button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
