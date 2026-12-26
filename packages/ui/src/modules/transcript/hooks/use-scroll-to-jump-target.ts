import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { TextRange } from "@ivin/plugin-api/ui"
import { useLayoutEffect, useRef } from "react"
import { jumpTargetOf, lightOf, type JumpTarget } from "../atoms/jump-target.ts"
import { rowHolding, type TranscriptRow } from "../rules/turns.ts"
import { rowAt, scrollRowTo } from "../adapters/transcript-rows.ts"
import { drawnRange, drawnText, textRects } from "../adapters/drawn-text.ts"
import { locateRange } from "../rules/highlight-lines.ts"

export function useScrollToJumpTarget({
  sessionId,
  rows,
  rowsBeforeFilters,
  headerItemId,
  scroller,
  following,
  pin,
}: {
  sessionId: string
  rows: ReadonlyArray<TranscriptRow>
  rowsBeforeFilters: ReadonlyArray<TranscriptRow>
  headerItemId: string | undefined
  scroller: React.RefObject<HTMLElement | null>
  following: React.RefObject<boolean>
  pin: (find: () => HTMLElement | null) => void
}) {
  const target = useAtomValue(jumpTargetOf(sessionId))
  const setTarget = useAtomSet(jumpTargetOf(sessionId))
  const setLight = useAtomSet(lightOf(sessionId))
  const latestRows = useRef(rows)
  latestRows.current = rows

  useLayoutEffect(() => {
    const view = scroller.current
    if (target === null || view === null) return
    const index = rowHolding(rows, target.itemId)
    if (index === -1 && target.itemId !== headerItemId) {
      // A filter hides the item: a target left set would stop the transcript's trimming.
      if (rowHolding(rowsBeforeFilters, target.itemId) !== -1) setTarget(null)
      return
    }
    // Or the next streamed item pulls the view back to the end.
    following.current = false
    const row = index === -1 ? undefined : rowAt(view, index)
    const { itemId } = target
    const findRow = () => rowAt(view, rowHolding(latestRows.current, itemId)) ?? null
    if (row) {
      scrollRowTo(view, row)
      pin(findRow)
    } else view.scrollTop = 0
    setTarget(null)
    if (target.light === undefined) return
    // A frame later the row is drawn, so what lights can be measured and brought to the middle;
    // not cancelled, since clearing the target runs this effect again.
    const light = () => {
      const lit = litRect(view, target)
      if (lit !== null) {
        const box = view.getBoundingClientRect()
        const top = Math.max(LIT_MARGIN, (view.clientHeight - lit.height) / 2)
        view.scrollTop += lit.top - box.top - top
        pin(findRow)
      }
      setLight({ ...target })
    }
    requestAnimationFrame(() => {
      if (unfoldCutText(view, target)) requestAnimationFrame(light)
      else light()
    })
  }, [rows, rowsBeforeFilters, target, headerItemId, scroller, following, pin, setTarget, setLight])
}

const LIT_MARGIN = 24

const rangeOf = (element: Element, light: TextRange) => {
  const at = locateRange(drawnText(element), light)
  return at && drawnRange(element, at.start, at.end)
}

const messageElement = (view: HTMLElement, itemId: string) =>
  view.querySelector(`[data-message-text][data-item-id="${CSS.escape(itemId)}"]`)

// Answers true when the text to light was cut, and its message has been asked to unfold.
const unfoldCutText = (view: HTMLElement, target: JumpTarget): boolean => {
  if (target.light === "message" || target.light === undefined) return false
  const element = messageElement(view, target.itemId)
  const clip = element?.querySelector("[data-text-clip]")
  if (!element || !clip) return false
  const range = rangeOf(element, target.light)
  const { bottom } = clip.getBoundingClientRect()
  const isCut = (rect: DOMRect) => (rect.top + rect.bottom) / 2 > bottom
  if (range === null || !textRects(element, range).some(isCut)) return false
  const toggle = element.querySelector<HTMLElement>("[data-text-unfold]")
  toggle?.click()
  return toggle !== null
}

const litRect = (view: HTMLElement, { itemId, light }: JumpTarget): DOMRect | null => {
  const element = messageElement(view, itemId)
  if (element === null) return null
  if (light === "message" || light === undefined) return element.getBoundingClientRect()
  return rangeOf(element, light)?.getClientRects()[0] ?? null
}
