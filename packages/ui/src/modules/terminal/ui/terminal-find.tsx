import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { SearchField } from "../../../core/components/search-field/search-field.tsx"
import { matchesText } from "../rules/exit-message.ts"
import type { TerminalMatches } from "../rules/terminal-emulator.ts"
import type { TerminalSurfaceHandle } from "./terminal-surface.tsx"
import "./terminal-find.css"

export function TerminalFind({
  surface,
  matches,
  focusRequest,
  onClose,
}: {
  surface: React.RefObject<TerminalSurfaceHandle | null>
  matches: TerminalMatches | null
  // Changes each time the find command runs while the panel is open, to focus its field again.
  focusRequest: number
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (query === "") surface.current?.clearFind()
    else surface.current?.find(query, "next", true)
  }, [surface, query])
  useEffect(() => {
    panel.current?.querySelector("input")?.select()
  }, [focusRequest])

  const next = () => surface.current?.find(query, "next")
  const previous = () => surface.current?.find(query, "previous")
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    if (event.shiftKey) previous()
    else next()
  }

  return (
    <div
      ref={panel}
      className="iv-terminal-find"
      role="search"
      onKeyDownCapture={onKeyDownCapture}
      onKeyDown={onKeyDown}
    >
      <SearchField
        label="Find in terminal"
        placeholder="Find"
        value={query}
        autoFocus
        onChange={setQuery}
      />
      <span className="iv-terminal-find__count" aria-live="polite">
        {matchesText(query, matches)}
      </span>
      <IconButton
        icon="arrow-up"
        label="Previous match"
        tooltip="Previous match (⇧↵)"
        size="sm"
        variant="ghost"
        onClick={previous}
      />
      <IconButton
        icon="arrow-down"
        label="Next match"
        tooltip="Next match (↵)"
        size="sm"
        variant="ghost"
        onClick={next}
      />
      <IconButton
        icon="x"
        label="Close find"
        tooltip="Close (Esc)"
        size="sm"
        variant="ghost"
        onClick={onClose}
      />
    </div>
  )
}
