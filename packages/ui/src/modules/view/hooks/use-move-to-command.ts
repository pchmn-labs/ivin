import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { movesOfFocusedView, openMoveMenu } from "../adapters/view-tabs.ts"
import { placementNames } from "../rules/placement.ts"

export function useMoveToCommand() {
  useCommandHandler("view.moveTo", openMoveMenu, true, () => {
    const moves = movesOfFocusedView()
    if (moves === undefined) return null
    const { from, targets, move } = moves
    return {
      placeholder: "Move the view to",
      items: [from, ...targets].map((placement) => ({
        id: placement,
        label: placementNames[placement],
        current: placement === from,
      })),
      pick: (id) => {
        const to = targets.find((target) => target === id)
        if (to !== undefined) move(to)
      },
    }
  })
}
