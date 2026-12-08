import type { TranscriptSelectionPart } from "@ivin/plugin-api/ui"
import type { ItemPart } from "../rules/selected-items.ts"
import { drawnOffset, drawnText } from "./drawn-text.ts"

export interface DrawnSelection {
  readonly range: Range
  readonly text: string
  // The items the selection covers among those drawn, in the page's order.
  readonly covered: ReadonlyArray<ItemPart>
  readonly drawn: ReadonlySet<string>
  // The selection's piece of each message row that can hold a highlight (`data-message-text`).
  readonly parts: ReadonlyArray<TranscriptSelectionPart>
}

const ITEM = "[data-item-id]"

// Null unless the page's selection holds text and both its ends sit in `list`.
export const readSelection = (list: Element): DrawnSelection | null => {
  const selection = document.getSelection()
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
  const { anchorNode, focusNode } = selection
  if (anchorNode === null || focusNode === null) return null
  if (!list.contains(anchorNode) || !list.contains(focusNode)) return null
  const text = selection.toString()
  if (text.trim() === "") return null
  const range = selection.getRangeAt(0)
  // A subagent's steps drawn inside its tool call belong to that call.
  const items = [...list.querySelectorAll<HTMLElement>(ITEM)].filter(
    (element) => element.parentElement?.closest(ITEM) == null,
  )
  const covered = items.flatMap((element) => {
    if (!range.intersectsNode(element)) return []
    const part = coveredText(range, element)
    return part.trim() === "" ? [] : [{ id: element.dataset["itemId"]!, text: part.trim() }]
  })
  return {
    range,
    text,
    covered,
    drawn: new Set(items.map((element) => element.dataset["itemId"]!)),
    parts: [...list.querySelectorAll<HTMLElement>("[data-message-text]")].flatMap((element) =>
      range.intersectsNode(element) ? partOf(range, element) : [],
    ),
  }
}

const partOf = (range: Range, element: HTMLElement) => {
  const inside = document.createRange()
  inside.selectNodeContents(element)
  const from = range.compareBoundaryPoints(Range.START_TO_START, inside) > 0 ? range : inside
  const to = range.compareBoundaryPoints(Range.END_TO_END, inside) < 0 ? range : inside
  const start = drawnOffset(element, from.startContainer, from.startOffset)
  const end = drawnOffset(element, to.endContainer, to.endOffset)
  const text = drawnText(element).slice(start, end)
  if (text.trim() === "") return []
  const { itemId, position, role } = element.dataset
  return [
    {
      itemId: itemId!,
      position: Number(position),
      role: role === "user" ? ("user" as const) : ("assistant" as const),
      start,
      end,
      text,
    },
  ]
}

const coveredText = (range: Range, element: Element) => {
  const part = document.createRange()
  part.selectNodeContents(element)
  if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0)
    part.setStart(range.startContainer, range.startOffset)
  if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0)
    part.setEnd(range.endContainer, range.endOffset)
  const contents = part.cloneContents()
  for (const time of contents.querySelectorAll(".iv-message-actions__time")) time.remove()
  return contents.textContent ?? ""
}
