import type { SubView } from "@ivin/contracts/tab"
import type { ViewPlacement } from "@ivin/plugin-api/ui"
import { Effect } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import { serverRuntime } from "../../../core/server-client.ts"
import { closeSideView } from "../../tab/atoms/close-side-view.ts"
import { closeSubView } from "../../tab/atoms/close-sub-view.ts"
import { sideColumnOf } from "../../tab/atoms/get-side-column.ts"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { openSideView } from "../../tab/atoms/open-side-view.ts"
import { openSubView } from "../../tab/atoms/open-sub-view.ts"
import { withSideViewClosed } from "../../tab/rules/side-column.ts"
import { withSubViewClosed } from "../../tab/rules/sub-views.ts"
import { withSheetViewClosed, withSheetViewOpen } from "../rules/overlay-views.ts"
import { dialogViewOf, sheetViewsOf } from "./overlay-views.ts"
import { NoProjectOpen } from "./open-view.ts"
import { windowViewAtom } from "./window-view.ts"
import { closePage } from "../../tab/atoms/close-page.ts"
import { openPage } from "../../tab/atoms/open-page.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { settingsPageOpenAtom } from "../../setting/atoms/settings-page.ts"

export interface MoveView {
  readonly sessionId: string
  readonly workingFolder: string
  readonly view: SubView
  readonly from: ViewPlacement
  readonly to: ViewPlacement
}

export const moveViewAtom = serverRuntime.fn<MoveView>()(
  Effect.fnUntraced(function* ({ sessionId, workingFolder, view, from, to }, get) {
    const registry = get.registry
    const sheet = sheetViewsOf(sessionId, workingFolder)
    const dialog = dialogViewOf(sessionId, workingFolder)
    const subViews = subViewsOf(sessionId, workingFolder)
    const side = sideColumnOf(sessionId, workingFolder)
    const sheetBefore = registry.get(sheet)
    const dialogBefore = registry.get(dialog)
    const subViewsBefore = registry.get(subViews.value)
    const sideBefore = registry.get(side.value)
    // The server stores both, and takes the view out of one when it opens in the other.
    const toStored = to === "subView" || to === "side"
    let putBack: Effect.Effect<void, never, AtomRegistry.AtomRegistry> = Effect.void
    if (from === "subView") {
      if (toStored) {
        yield* subViews.set(withSubViewClosed(subViewsBefore, view))
        putBack = subViews.set(subViewsBefore)
      } else yield* closeSubView(sessionId, workingFolder, view)
    } else if (from === "side") {
      if (toStored) {
        yield* side.set(withSideViewClosed(sideBefore, view))
        putBack = side.set(sideBefore)
      } else yield* closeSideView({ sessionId, workingFolder, view })
    } else if (from === "sheet") {
      registry.set(sheet, withSheetViewClosed(sheetBefore, view))
      putBack = Effect.sync(() => registry.set(sheet, sheetBefore))
    } else {
      registry.set(dialog, null)
      putBack = Effect.sync(() => registry.set(dialog, dialogBefore))
    }

    if (to === "sheet") registry.set(sheet, withSheetViewOpen(registry.get(sheet), view))
    else if (to === "dialog") registry.set(dialog, view)
    else if (to === "side")
      yield* openSideView({ sessionId, workingFolder, view }).pipe(Effect.onError(() => putBack))
    else yield* openSubView(sessionId, workingFolder, view).pipe(Effect.onError(() => putBack))
    return undefined
  }),
)

export interface MoveOutsideSession {
  readonly view: SubView
  readonly from: "page" | "window"
}

// Between the current project's tab and the whole window, the only two placements outside a session.
export const moveOutsideSessionAtom = serverRuntime.fn<MoveOutsideSession>()(
  Effect.fnUntraced(function* ({ view, from }, get) {
    const registry = get.registry
    const projectPath = registry.get(selectedProjectAtom)?.path ?? null
    if (projectPath === null) return yield* new NoProjectOpen()
    if (from === "page") {
      yield* closePage(projectPath, view)
      registry.set(settingsPageOpenAtom, false)
      registry.set(windowViewAtom, view)
    } else {
      yield* openPage(projectPath, view)
      registry.set(windowViewAtom, null)
    }
    return undefined
  }),
)
