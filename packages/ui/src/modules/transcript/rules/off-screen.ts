import type { TranscriptItem } from "@ivin/contracts/transcript"
import type { TranscriptPlace } from "./transcript-place.ts"
import { isSubagentStep } from "./turns.ts"

// Past this many pages arrived since its view closed, a transcript left scrolled back reopens at its end.
const PAGES_ARRIVED = 4

// Off screen, a transcript keeps its last page, or one page above the place it was left scrolled back to.
export const keptOffScreen = (
  items: ReadonlyArray<TranscriptItem>,
  place: TranscriptPlace | null,
  pageSize: number,
  // The last item's position when the view closed; null counts every item below the place.
  leftAt: number | null,
): { readonly dropped: ReadonlyArray<string>; readonly placeKept: boolean } => {
  // Subagent steps are not rows, so they count for no page.
  const main = items.filter((item) => !isSubagentStep(item))
  const scrolledBack = place !== null && !place.atEnd
  const anchorId = scrolledBack ? place.rowId?.replace(/^work:/, "") : undefined
  const anchor = anchorId === undefined ? -1 : main.findIndex((item) => item.id === anchorId)
  const arrived = main.filter(
    (item, at) => at > anchor && (leftAt === null || item.position > leftAt),
  ).length
  const placeHeld = anchor !== -1 && arrived <= pageSize * PAGES_ARRIVED
  const lastDropped = main[(placeHeld ? anchor : main.length) - pageSize - 1]
  return {
    dropped:
      lastDropped === undefined
        ? []
        : items.filter((item) => item.position <= lastDropped.position).map((item) => item.id),
    placeKept: placeHeld || !scrolledBack,
  }
}
