import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import type { TranscriptSelection } from "@ivin/plugin-api/ui"
import { readSelection } from "../adapters/read-selection.ts"
import { transcriptOf } from "../atoms/get-items.ts"
import {
  inTranscriptOrder,
  keepParts,
  selectedText,
  type ItemPart,
} from "../rules/selected-items.ts"

export interface ShownSelection {
  readonly selection: TranscriptSelection
  // Follows the page as it redraws, to place the menu.
  readonly range: Range
}

// The selection in the transcript's list once the user has finished making it; null with none or while `off`.
export function useTranscriptSelection({
  sessionId,
  container,
  menu,
  off,
}: {
  sessionId: string
  container: RefObject<HTMLElement | null>
  menu: RefObject<HTMLElement | null>
  off: boolean
}) {
  const registry = useContext(RegistryContext)
  const [shown, setShown] = useState<ShownSelection | null>(null)
  const open = useRef(false)
  useLayoutEffect(() => {
    open.current = shown !== null
  })

  useEffect(() => {
    if (off) return
    let pressed = false
    let kept: ReadonlyArray<ItemPart> = []
    const read = () => {
      const list = container.current?.querySelector(".iv-transcript__list")
      return list ? readSelection(list) : null
    }
    const track = () => {
      const drawn = read()
      kept = drawn === null ? [] : keepParts(kept, drawn.covered, drawn.drawn)
      return drawn
    }
    const settle = () => {
      const drawn = track()
      const parts = inTranscriptOrder(kept, registry.get(transcriptOf(sessionId).list.ids))
      if (drawn === null || parts.length === 0) return setShown(null)
      setShown({
        selection: {
          sessionId,
          text: selectedText(parts, drawn.drawn, drawn.text),
          itemIds: parts.map((part) => part.id),
          parts: drawn.parts,
        },
        range: drawn.range.cloneRange(),
      })
    }
    const inMenu = (target: EventTarget | null) =>
      target instanceof Node && menu.current?.contains(target) === true

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || inMenu(event.target)) return
      pressed = true
      kept = []
      setShown(null)
    }
    const onSelectionChange = () => {
      if (pressed) track()
    }
    const onPointerUp = () => {
      if (!pressed) return
      pressed = false
      settle()
    }
    // Only the user's own keys and clicks settle it, so a row that redraws under the selection keeps the menu.
    const onKeyUp = (event: KeyboardEvent) => {
      if (pressed || !selects(event) || inMenu(event.target)) return
      kept = []
      settle()
    }
    const onFocusIn = (event: FocusEvent) => {
      if (typesText(event.target)) setShown(null)
    }
    // Before the window's keybindings, so closing the menu does not also stop the agent.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open.current) return
      event.preventDefault()
      setShown(null)
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("selectionchange", onSelectionChange)
    window.addEventListener("pointerup", onPointerUp)
    window.addEventListener("pointercancel", onPointerUp)
    document.addEventListener("keyup", onKeyUp)
    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      setShown(null)
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("selectionchange", onSelectionChange)
      window.removeEventListener("pointerup", onPointerUp)
      window.removeEventListener("pointercancel", onPointerUp)
      document.removeEventListener("keyup", onKeyUp)
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("focusin", onFocusIn)
    }
  }, [off, sessionId, container, menu, registry])

  return { shown, close: () => setShown(null) }
}

const selects = (event: KeyboardEvent) =>
  event.shiftKey || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a")

const typesText = (target: EventTarget | null) =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLElement && target.isContentEditable)
