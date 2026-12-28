import type { ViewDeclaration, ViewPlacement } from "@ivin/contracts/plugin"

// Where an open view can move: its placements but the one it is in, in the manifest's order.
export const moveTargets = (
  declaration: Pick<ViewDeclaration, "placements"> | undefined,
  from: ViewPlacement,
): ReadonlyArray<ViewPlacement> =>
  declaration?.placements.filter((placement) => placement !== from) ?? []

export const placementNames: Record<ViewPlacement, string> = {
  subView: "Beside chat",
  side: "Side column",
  sheet: "Sheet",
  dialog: "Dialog",
  page: "Project tab",
  window: "Whole window",
}
