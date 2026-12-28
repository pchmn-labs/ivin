import { sameSubView, type SideColumn, type SubView } from "@ivin/contracts/tab"

export const noSideColumn = (sessionId: string): SideColumn => ({
  sessionId,
  views: [],
  hidden: false,
})

export const inSideColumn = (column: SideColumn, view: SubView): boolean =>
  column.views.some((open) => sameSubView(open.view, view))

export const withSideViewFolded = (
  column: SideColumn,
  view: SubView,
  folded: boolean,
): SideColumn => ({
  ...column,
  views: column.views.map((open) => (sameSubView(open.view, view) ? { ...open, folded } : open)),
})

export const withSideViewOpen = (column: SideColumn, view: SubView): SideColumn => ({
  ...(inSideColumn(column, view)
    ? withSideViewFolded(column, view, false)
    : { ...column, views: [...column.views, { view, folded: false }] }),
  hidden: false,
})

export const withSideViewClosed = (column: SideColumn, view: SubView): SideColumn => ({
  ...column,
  views: column.views.filter((open) => !sameSubView(open.view, view)),
})

export const withSideColumnHidden = (column: SideColumn, hidden: boolean): SideColumn => ({
  ...column,
  hidden,
})
