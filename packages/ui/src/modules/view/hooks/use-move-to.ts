import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { subViewKey, type SubView } from "@ivin/contracts/tab"
import type { ViewPlacement } from "@ivin/plugin-api/ui"
import { Exit } from "effect"
import { useLayoutEffect } from "react"
import type { CoreMenuItem } from "@ivin/kit"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import type { CloseScope } from "../../tab/rules/close-scope.ts"
import { moveOutsideSessionAtom, moveViewAtom } from "../atoms/move-view.ts"
import { declaredViewsAtom } from "../atoms/registered-views.ts"
import { moveTargets, placementNames } from "../rules/placement.ts"
import { declaredViewOf } from "../rules/view-title.ts"
import { NO_ROOM, sideColumnHasRoom } from "../../tab/adapters/side-column-room.ts"
import { focusViewTab, registerViewMoves } from "../adapters/view-tabs.ts"

// Lets the command palette list the moves of the view the focus is in.
function useViewMoves(
  view: SubView,
  from: ViewPlacement,
  targets: ReadonlyArray<ViewPlacement>,
  move: (to: ViewPlacement) => void,
) {
  useLayoutEffect(() =>
    targets.length === 0 ? undefined : registerViewMoves(subViewKey(view), { from, targets, move }),
  )
}

// The "Move to" section of a view's menu; empty for a view with one placement.
export function useMoveTo(
  sessionId: string,
  workingFolder: string,
  view: SubView,
  from: ViewPlacement,
): ReadonlyArray<CoreMenuItem> {
  const declaration = declaredViewOf(useAtomValue(declaredViewsAtom), view)
  const move = useAtomSet(moveViewAtom, { mode: "promiseExit" })
  const targets = moveTargets(declaration, from)
  const moveTo = async (to: ViewPlacement) => {
    const exit = await move({ sessionId, workingFolder, view, from, to })
    if (Exit.isFailure(exit)) return notify({ message: "Could not move the view." })
    if (to === "side" && !sideColumnHasRoom()) return notify({ message: NO_ROOM })
    // A dialog takes the focus itself.
    if (to !== "dialog") focusViewTab(subViewKey(view))
  }
  useViewMoves(view, from, targets, (to) => void moveTo(to))
  if (targets.length === 0) return []
  return [
    { heading: "Move to" },
    ...targets.map((to) => ({
      label: placementNames[to],
      onSelect: () => void moveTo(to),
    })),
  ]
}

// The "Move to" section of a `page` or `window` view's menu; empty unless it declares both.
export function useMoveOutsideSessionTo(
  view: SubView,
  from: "page" | "window",
): ReadonlyArray<CoreMenuItem> {
  const declaration = declaredViewOf(useAtomValue(declaredViewsAtom), view)
  const move = useAtomSet(moveOutsideSessionAtom, { mode: "promiseExit" })
  const targets = moveTargets(declaration, from)
  const moveTo = async () => {
    const exit = await move({ view, from })
    if (Exit.isFailure(exit)) return notify({ message: "Could not move the view." })
    focusViewTab(subViewKey(view))
  }
  useViewMoves(view, from, targets, () => void moveTo())
  if (targets.length === 0) return []
  return [
    { heading: "Move to" },
    ...targets.map((to) => ({
      label: placementNames[to],
      onSelect: () => void moveTo(),
    })),
  ]
}

const closeItems = (
  close: () => void,
  closeMany: ((scope: CloseScope) => void) | undefined,
  noun: "tabs" | "files",
): ReadonlyArray<CoreMenuItem> => [
  { label: "Close", onSelect: close },
  ...(closeMany === undefined
    ? []
    : [
        { label: `Close other ${noun}`, onSelect: () => closeMany("others") },
        { label: `Close ${noun} to the left`, onSelect: () => closeMany("left") },
        { label: `Close ${noun} to the right`, onSelect: () => closeMany("right") },
        { label: `Close all ${noun}`, onSelect: () => closeMany("all") },
      ]),
]

// Every tab menu, whatever the tab: Rename, the tab's own actions, "Move to", then Close.
export const tabMenu = ({
  rename,
  items = [],
  moveTo = [],
  close,
  closeMany,
  noun = "tabs",
}: {
  rename?: (() => void) | undefined
  items?: ReadonlyArray<CoreMenuItem>
  moveTo?: ReadonlyArray<CoreMenuItem>
  close: () => void
  closeMany?: (scope: CloseScope) => void
  noun?: "tabs" | "files"
}): ReadonlyArray<CoreMenuItem> =>
  [
    rename ? [{ label: "Rename", onSelect: rename }] : [],
    items,
    moveTo,
    closeItems(close, closeMany, noun),
  ]
    .filter((section) => section.length > 0)
    .flatMap((section, index) => (index === 0 ? section : ["separator" as const, ...section]))
