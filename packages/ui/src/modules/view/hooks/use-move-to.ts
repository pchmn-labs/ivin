import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { subViewKey, type SubView } from "@ivin/contracts/tab"
import type { ViewPlacement } from "@ivin/plugin-api/ui"
import { Exit } from "effect"
import { useLayoutEffect } from "react"
import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import type { CloseScope } from "../../tab/rules/close-scope.ts"
import { moveOutsideSessionAtom, moveViewAtom } from "../atoms/move-view.ts"
import { declaredViewsAtom } from "../atoms/registered-views.ts"
import { moveTargets, placementIcons, placementNames } from "../rules/placement.ts"
import { declaredViewOf } from "../rules/view-title.ts"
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
    // A dialog takes the focus itself.
    if (to !== "dialog") focusViewTab(subViewKey(view))
  }
  useViewMoves(view, from, targets, (to) => void moveTo(to))
  if (targets.length === 0) return []
  return [
    { heading: "Move to" },
    ...targets.map((to) => ({
      label: placementNames[to],
      icon: placementIcons[to],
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
      icon: placementIcons[to],
      onSelect: () => void moveTo(),
    })),
  ]
}

export const closeManyItems = (
  closeMany: (scope: CloseScope) => void,
  noun: "tabs" | "files",
): ReadonlyArray<CoreMenuItem> => [
  { label: `Close other ${noun}`, onSelect: () => closeMany("others") },
  { label: `Close ${noun} to the left`, onSelect: () => closeMany("left") },
  { label: `Close ${noun} to the right`, onSelect: () => closeMany("right") },
  { label: `Close all ${noun}`, onSelect: () => closeMany("all") },
]

// A tab's right-click menu: Rename when the view has it, the file's open actions, its "Move to" section, then Close.
export const tabMenu = (
  moveTo: ReadonlyArray<CoreMenuItem>,
  close: () => void,
  rename?: () => void,
  closeMany?: (scope: CloseScope) => void,
  fileItems: ReadonlyArray<CoreMenuItem> = [],
): ReadonlyArray<CoreMenuItem> => [
  ...(rename
    ? [{ label: "Rename", icon: "pencil" as const, onSelect: rename }, "separator" as const]
    : []),
  ...fileItems,
  ...(fileItems.length > 0 ? ["separator" as const] : []),
  ...moveTo,
  ...(moveTo.length > 0 ? ["separator" as const] : []),
  { label: "Close", onSelect: close },
  ...(closeMany ? closeManyItems(closeMany, "files") : []),
]
