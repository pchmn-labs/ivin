import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useContext, useLayoutEffect, useRef } from "react"
import { setFoldAtom } from "../atoms/folds.ts"
import { transcriptOf } from "../atoms/get-items.ts"
import { jumpTargetOf, lightOf, type JumpTarget } from "../atoms/jump-target.ts"
import { exchangeHolding, foldsAround, rowHolding, type TranscriptRow } from "../rules/turns.ts"
import { rowAt, scrollRowTo } from "../adapters/transcript-rows.ts"
import { drawnRange, drawnText } from "../adapters/drawn-text.ts"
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
  const setFold = useAtomSet(setFoldAtom)
  const registry = useContext(RegistryContext)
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
    const exchange = exchangeHolding(rows, itemId)
    const held = rows[index]
    const isFolded = !exchange && held?.type === "work" && held.itemIds.includes(itemId)
    if (exchange) setFold({ sessionId, key: exchange.id, open: true })
    else if (isFolded) {
      const work = registry.get(transcriptOf(sessionId).work(false)(held.id))
      for (const key of work === null ? [held.id] : foldsAround(held.id, work, itemId))
        setFold({ sessionId, key, open: true })
    }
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
    // A folded row takes one more frame to draw what it holds.
    requestAnimationFrame(exchange || isFolded ? () => requestAnimationFrame(light) : light)
  }, [
    sessionId,
    rows,
    rowsBeforeFilters,
    target,
    headerItemId,
    scroller,
    following,
    pin,
    setTarget,
    setLight,
    setFold,
    registry,
  ])
}

const LIT_MARGIN = 24

const litRect = (view: HTMLElement, { itemId, light }: JumpTarget): DOMRect | null => {
  const id = CSS.escape(itemId)
  // An exchange shows the first line of a message, so the message lights whole.
  const line = view.querySelector(`[data-exchange-item="${id}"]`)
  if (line !== null) return line.getBoundingClientRect()
  const element =
    view.querySelector(`[data-message-text][data-item-id="${id}"]`) ??
    view.querySelector(`[data-item-id="${id}"]`)
  if (element === null) return null
  if (light === "message" || light === undefined) return element.getBoundingClientRect()
  const at = locateRange(drawnText(element), light)
  const range = at && drawnRange(element, at.start, at.end)
  return range?.getClientRects()[0] ?? null
}
