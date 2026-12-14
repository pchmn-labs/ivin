import { sameSubView, subViewKey, type SubView, type TabSubViews } from "@ivin/contracts/tab"
import { reorder } from "./reorder.ts"

export { sameSubView, subViewKey } from "@ivin/contracts/tab"

export const noSubViews = (sessionId: string): TabSubViews => ({
  sessionId,
  subViews: [],
  selected: null,
  fullWidth: false,
  sessionTabSelected: false,
})

export const withSubViewOpen = (state: TabSubViews, subView: SubView): TabSubViews => ({
  ...state,
  subViews: state.subViews.some((open) => sameSubView(open, subView))
    ? state.subViews
    : [...state.subViews, subView],
  selected: subView,
  sessionTabSelected: false,
})

// `keys` are `subViewKey`s.
export const withSubViewsReordered = (
  state: TabSubViews,
  keys: ReadonlyArray<string>,
): TabSubViews => {
  const byKey = new Map(state.subViews.map((subView) => [subViewKey(subView), subView]))
  return { ...state, subViews: reorder([...byKey.keys()], keys).map((key) => byKey.get(key)!) }
}

export const withFullWidth = (state: TabSubViews, fullWidth: boolean): TabSubViews => ({
  ...state,
  fullWidth,
  sessionTabSelected: fullWidth && state.sessionTabSelected,
})

export const withSessionTabSelected = (state: TabSubViews): TabSubViews => ({
  ...state,
  sessionTabSelected: state.fullWidth,
})

export type RowTab = SubView | "session"

export const adjacentRowTab = (state: TabSubViews, step: 1 | -1): RowTab | null => {
  if (state.selected === null) return null
  const row: RowTab[] = state.fullWidth ? ["session", ...state.subViews] : [...state.subViews]
  const selected = state.selected
  const current = state.sessionTabSelected
    ? 0
    : row.findIndex((tab) => tab !== "session" && sameSubView(tab, selected))
  return row[(current + step + row.length) % row.length] ?? null
}

export const withSubViewClosed = (state: TabSubViews, subView: SubView): TabSubViews => {
  const index = state.subViews.findIndex((open) => sameSubView(open, subView))
  if (index === -1) return state
  const subViews = state.subViews.filter((_, i) => i !== index)
  const wasSelected = state.selected !== null && sameSubView(state.selected, subView)
  return {
    ...state,
    subViews,
    selected: wasSelected ? (subViews[index] ?? subViews[index - 1] ?? null) : state.selected,
  }
}

// The file a `files/file` view edits; the app holds its unsaved edits.
export const editedFileOf = (subView: SubView): string | null => {
  const path = subView.params["path"]
  return subView.view === "files/file" && typeof path === "string" ? path : null
}

// The folder a `files/file` view reads in, when it is not the session's working folder.
export const folderOf = (subView: SubView): string | null => {
  const folder = subView.params["folder"]
  return typeof folder === "string" ? folder : null
}

export const shownFileOf = (subView: SubView): string | null =>
  subView.view === "files/file" || subView.view === "changes/diff" ? pathOf(subView) : null

export const pathOf = (subView: SubView): string | null => {
  const path = subView.params["path"]
  return typeof path === "string" ? path : null
}
