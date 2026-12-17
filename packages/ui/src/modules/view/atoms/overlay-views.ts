import type { SubView } from "@ivin/contracts/tab"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { noSheetViews, type SheetViews } from "../rules/overlay-views.ts"

// Keyed by working folder too, so a session that moves starts again with none open.
export const sheetViews = makeKeyedValues<SheetViews>(noSheetViews)
export const dialogViews = makeKeyedValues<SubView | null>(null)

export const sheetViewsOf = (sessionId: string, workingFolder: string) =>
  sheetViews.of(`${sessionId}\n${workingFolder}`)

export const dialogViewOf = (sessionId: string, workingFolder: string) =>
  dialogViews.of(`${sessionId}\n${workingFolder}`)
