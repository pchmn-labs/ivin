import type { TranscriptItem } from "@ivin/contracts/transcript"
import type { TranscriptPlace } from "./transcript-place.ts"
import { isSubagentStep } from "./turns.ts"

// Past this many pages below a place left scrolled back, the transcript reopens at its end instead.
const PAGES_BELOW_PLACE = 4

// Off screen, a transcript keeps its last page, or one page above the place it was left scrolled back to.
export const keptOffScreen = (
  items: ReadonlyArray<TranscriptItem>,
  place: TranscriptPlace | null,
  pageSize: number,
): { readonly dropped: ReadonlyArray<string>; readonly placeKept: boolean } => {
  // Subagent steps are not rows, so they count for no page.
  const main = items.filter((item) => !isSubagentStep(item))
  const scrolledBack = place !== null && !place.atEnd
  const anchorId = scrolledBack ? place.rowId?.replace(/^work:/, "") : undefined
  const anchor = anchorId === undefined ? -1 : main.findIndex((item) => item.id === anchorId)
  const placeHeld = anchor !== -1 && main.length - anchor <= pageSize * PAGES_BELOW_PLACE
  const lastDropped = main[(placeHeld ? anchor : main.length) - pageSize - 1]
  return {
    dropped:
      lastDropped === undefined
        ? []
        : items.filter((item) => item.position <= lastDropped.position).map((item) => item.id),
    placeKept: placeHeld || !scrolledBack,
  }
}
