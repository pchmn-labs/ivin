import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { subViewKey, type SubView } from "@ivin/contracts/tab"
import type { ViewPlacement } from "@ivin/plugin-api/ui"
import { Exit } from "effect"
import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import type { CloseSide } from "../../tab/rules/close-side.ts"
import { moveViewAtom } from "../atoms/move-view.ts"
import { declaredViewsAtom } from "../atoms/registered-views.ts"
import { moveTargets, placementIcons, placementNames } from "../rules/placement.ts"
import { declaredViewOf } from "../rules/view-title.ts"
import { focusViewTab } from "../adapters/view-tabs.ts"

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
  if (targets.length === 0) return []
  const moveTo = async (to: ViewPlacement) => {
    const exit = await move({ sessionId, workingFolder, view, from, to })
    if (Exit.isFailure(exit)) return notify({ message: "Could not move the view." })
    // A dialog takes the focus itself.
    if (to !== "dialog") focusViewTab(subViewKey(view))
  }
  return [
    { heading: "Move to" },
    ...targets.map((to) => ({
      label: placementNames[to],
      icon: placementIcons[to],
      onSelect: () => void moveTo(to),
    })),
  ]
}

export const closeManyItems = (
  closeMany: (side: CloseSide) => void,
  noun: "tabs" | "files",
): ReadonlyArray<CoreMenuItem> => [
  { label: `Close all ${noun}`, onSelect: () => closeMany("all") },
  { label: `Close ${noun} to the left`, onSelect: () => closeMany("left") },
  { label: `Close ${noun} to the right`, onSelect: () => closeMany("right") },
]

// A tab's right-click menu: Rename when the view has it, its "Move to" section, then Close.
export const tabMenu = (
  moveTo: ReadonlyArray<CoreMenuItem>,
  close: () => void,
  rename?: () => void,
  closeMany?: (side: CloseSide) => void,
): ReadonlyArray<CoreMenuItem> => [
  ...(rename
    ? [{ label: "Rename", icon: "pencil" as const, onSelect: rename }, "separator" as const]
    : []),
  ...moveTo,
  ...(moveTo.length > 0 ? ["separator" as const] : []),
  { label: "Close", icon: "x", onSelect: close },
  ...(closeMany ? closeManyItems(closeMany, "files") : []),
]
