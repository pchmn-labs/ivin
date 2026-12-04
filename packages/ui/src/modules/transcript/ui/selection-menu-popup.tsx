import { Popover } from "@base-ui/react/popover"
import { useRef, useState, type KeyboardEvent, type RefObject } from "react"
import type { TranscriptActionContribution } from "../../plugin/atoms/contributions.ts"
import { Icon } from "../../../core/components/icon/icon.tsx"
import "./selection-menu.css"

export interface SelectionMenuProps {
  readonly range: Range
  readonly text: string
  readonly actions: ReadonlyArray<TranscriptActionContribution>
  readonly container: RefObject<HTMLElement | null>
  readonly menu: RefObject<HTMLDivElement | null>
  readonly onRun: (action: TranscriptActionContribution) => void
  readonly onClose: () => void
}

// From the selection's top to its last line, at the point where it ends: the menu opens under that point, or above the selection.
const endOf = (range: Range): DOMRect | null => {
  const lines = [...range.getClientRects()].filter((rect) => rect.width > 0)
  const last = lines.at(-1)
  if (last === undefined) return null
  const top = range.getBoundingClientRect().top
  return new DOMRect(last.right, top, 0, last.bottom - top)
}

const wordsIn = (text: string) => text.trim().split(/\s+/).length

export default function SelectionMenuPopup({
  range,
  text,
  actions,
  container,
  menu,
  onRun,
  onClose,
}: SelectionMenuProps) {
  const [focused, setFocused] = useState(0)
  // A row that redraws under the selection empties the range for a moment; the menu stays where it was.
  const lastRect = useRef<DOMRect | null>(null)
  const anchor = {
    getBoundingClientRect: () => {
      lastRect.current = endOf(range) ?? lastRect.current
      return lastRect.current ?? new DOMRect()
    },
  }
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const to =
      event.key === "ArrowDown"
        ? (focused + 1) % actions.length
        : event.key === "ArrowUp"
          ? (focused - 1 + actions.length) % actions.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? actions.length - 1
              : null
    if (to === null) return
    event.preventDefault()
    setFocused(to)
    menu.current?.querySelectorAll("button")[to]?.focus()
  }
  const words = wordsIn(text)
  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal container={container}>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={6}
          alignOffset={-12}
          collisionPadding={8}
          collisionBoundary={container.current ?? "clipping-ancestors"}
          className="iv-selection-menu__positioner"
        >
          <Popover.Popup initialFocus={false} finalFocus={false} className="iv-selection-menu">
            <div className="iv-selection-menu__head" aria-hidden="true">
              {words} {words === 1 ? "word" : "words"} selected
            </div>
            <div
              ref={menu}
              role="toolbar"
              aria-orientation="vertical"
              aria-label="Actions on the selected text"
              // Keeps the selection: a press on the menu would otherwise clear it.
              onMouseDown={(event) => event.preventDefault()}
              onKeyDown={move}
            >
              {actions.map((contribution, index) => (
                <button
                  key={`${contribution.pluginId}/${index}`}
                  type="button"
                  className="iv-selection-menu__action"
                  tabIndex={index === focused ? 0 : -1}
                  onClick={() => onRun(contribution)}
                >
                  <Icon name={contribution.action.icon} size={14} />
                  <span className="iv-selection-menu__title">{contribution.action.title}</span>
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
